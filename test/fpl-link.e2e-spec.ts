import { randomInt, randomUUID } from 'node:crypto';
import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { FPL_LINK_QUEUE, type VerifyLinkData } from '../src/common/queues.js';
import type { FplClient } from '../src/modules/fpl/fpl.client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { FplLinkVerifyProcessor } from '../src/worker/fpl-link-verify.processor.js';
import type { ManagerSyncQueue } from '../src/worker/manager-sync.queue.js';

describe('FPL link (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let queue: Queue<VerifyLinkData>;

  const emails: string[] = [];
  const entryId = randomInt(1_000_000_000, 2_000_000_000);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    queue = app.get(getQueueToken(FPL_LINK_QUEUE));
    // Test-only Redis keys (bull-test), so this never touches dev jobs.
    await queue.obliterate({ force: true });
  });

  afterAll(async () => {
    await queue.obliterate({ force: true });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  async function signUp(): Promise<string> {
    const email = `e2e-${randomUUID()}@example.com`;
    emails.push(email);
    const response = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    return response.body.accessToken;
  }

  const call = (method: 'get' | 'post', path: string, token: string) =>
    request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${token}`);

  // Runs the worker's code on the queued job, with a fake FPL.
  async function runWorker(job: Job<VerifyLinkData>, teamName: string) {
    const fpl = { getEntry: async () => ({ id: entryId, name: teamName }) };
    const processor = new FplLinkVerifyProcessor(
      prisma,
      fpl as unknown as FplClient,
      { add: async () => {} } as unknown as ManagerSyncQueue,
    );
    const result = await processor.process(job);
    await job.remove();
    return result;
  }

  it('needs a token on every route', async () => {
    const server = app.getHttpServer();
    await request(server).post('/fpl-link').expect(401);
    await request(server).post('/fpl-link/verify').expect(401);
    await request(server).get('/fpl-link').expect(401);
  });

  it('links one owner per FPL team', async () => {
    const owner = await signUp();
    const other = await signUp();

    await call('get', '/fpl-link', owner).expect(404);
    await call('post', '/fpl-link', owner).send({ fplEntryId: -1 }).expect(400);

    // Both accounts can have a pending link to the same team.
    const first = await call('post', '/fpl-link', owner)
      .send({ fplEntryId: entryId })
      .expect(201);
    const second = await call('post', '/fpl-link', owner)
      .send({ fplEntryId: entryId })
      .expect(201);
    expect(second.body.verifyCode).not.toBe(first.body.verifyCode);
    const rival = await call('post', '/fpl-link', other)
      .send({ fplEntryId: entryId })
      .expect(201);

    // Five quick taps: one job.
    for (let i = 0; i < 5; i++) {
      await call('post', '/fpl-link/verify', owner).expect(202);
    }
    expect(await queue.getWaiting()).toHaveLength(1);

    // Without the code it fails, and the user can try again.
    let [job] = await queue.getWaiting();
    expect(await runWorker(job, 'No code here')).toBe('code_not_found');
    await call('post', '/fpl-link/verify', owner).expect(202);
    [job] = await queue.getWaiting();
    expect(await runWorker(job, `XI ${second.body.verifyCode}`)).toBe(
      'verified',
    );

    const verified = await call('get', '/fpl-link', owner).expect(200);
    expect(verified.body).toMatchObject({
      status: 'verified',
      verifyCode: null,
      failureReason: null,
    });

    // The rival's earlier link hits the partial unique index.
    await call('post', '/fpl-link/verify', other).expect(202);
    [job] = await queue.getWaiting();
    expect(await runWorker(job, `XI ${rival.body.verifyCode}`)).toBe(
      'already_linked',
    );

    await call('post', '/fpl-link', owner)
      .send({ fplEntryId: entryId + 1 })
      .expect(409);
    await call('post', '/fpl-link/verify', owner).expect(409);
    // Anyone may view a team, even one someone else has verified.
    await call('post', '/fpl-link', other)
      .send({ fplEntryId: entryId })
      .expect(201);
  });
});
