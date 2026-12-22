import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteUsers } from './helpers.js';

describe('Groups (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await deleteUsers(prisma, emails);
    await app.close();
  });

  async function signUp() {
    const email = `e2e-${randomUUID()}@example.com`;
    emails.push(email);
    const { body } = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const server = app.getHttpServer();
    return {
      get: (path: string) => request(server).get(path).set(auth),
      post: (path: string) => request(server).post(path).set(auth),
    };
  }

  it('lets only members see a group', async () => {
    const owner = await signUp();
    const friend = await signUp();
    const outsider = await signUp();

    const { body: group } = await owner
      .post('/groups')
      .send({ name: 'Work league' })
      .expect(201);
    await friend.get(`/groups/${group.id}`).expect(404);

    for (let i = 0; i < 2; i++) {
      await friend
        .post('/groups/join')
        .send({ inviteCode: group.inviteCode.toLowerCase() })
        .expect(200);
    }
    const seen = await friend.get(`/groups/${group.id}`).expect(200);
    expect(seen.body.memberCount).toBe(2);
    expect(JSON.stringify(seen.body)).not.toContain('@');

    await outsider.get(`/groups/${group.id}`).expect(404);
    await outsider.get('/groups').expect(200, { groups: [] });
    await outsider
      .post('/groups/join')
      .send({ inviteCode: 'NOPE' })
      .expect(404);
    await outsider.get('/groups/not-a-uuid').expect(400);
  });
});
