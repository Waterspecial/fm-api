import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteUsers } from './helpers.js';

describe('Wagers (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  const season = '2998/99';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    // Its deadline is the soonest in the future, so new wagers land on it.
    await prisma.gameweek.create({
      data: {
        season,
        number: 38,
        deadline: new Date(Date.now() + 60 * 60 * 1000),
        isCurrent: false,
        isNext: false,
        finished: false,
        dataChecked: false,
      },
    });
  });

  afterAll(async () => {
    await deleteUsers(prisma, emails);
    await prisma.gameweek.deleteMany({ where: { season } });
    await app.close();
  });

  async function signUp(verified = true) {
    const email = `e2e-${randomUUID()}@example.com`;
    emails.push(email);
    const server = app.getHttpServer();
    const { body } = await request(server)
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    const userId: string = body.user.id;
    if (verified) {
      await prisma.fplLink.create({
        data: {
          userId,
          fplEntryId: randomInt(1_000_000_000, 2_000_000_000),
          verifyCode: 'FMTEST22',
          codeExpiresAt: new Date(),
          status: 'verified',
        },
      });
    }
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const get = (path: string) => request(server).get(path).set(auth);
    const post = (path: string, key: string = randomUUID()) =>
      request(server).post(path).set(auth).set('Idempotency-Key', key);
    const balance = async () => (await get('/wallet')).body.balance as number;
    return { userId, get, post, balance };
  }

  const publicWager = { visibility: 'public', stake: 50 };

  it('stakes once however often the request is repeated', async () => {
    const creator = await signUp();
    const key = randomUUID();

    const replies = await Promise.all(
      [1, 2, 3].map(() => creator.post('/wagers', key).send(publicWager)),
    );
    expect(replies.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(new Set(replies.map((r) => r.body.id)).size).toBe(1);
    expect(await creator.balance()).toBe(950);
    await creator
      .post('/wagers', key)
      .send({ ...publicWager, stake: 60 })
      .expect(422);
  });

  it('enforces the rules and never overspends', async () => {
    const creator = await signUp();
    const unverified = await signUp(false);

    await unverified.post('/wagers').send(publicWager).expect(403);
    await creator.post('/wagers', '').send(publicWager).expect(400);
    await creator
      .post('/wagers')
      .send({ visibility: 'public', stake: 101 })
      .expect(400);
    await creator
      .post('/wagers')
      .send({ visibility: 'private', stake: 50 })
      .expect(400);
    expect(await creator.balance()).toBe(1000);

    // Ten at once: the limit is checked against the balance left each time.
    await Promise.all(
      Array.from({ length: 10 }, () =>
        creator.post('/wagers').send({ visibility: 'public', stake: 90 }),
      ),
    );
    const { body } = await creator.get('/me/wagers?limit=100').expect(200);
    expect(await creator.balance()).toBe(1000 - 90 * body.total);
    expect(await creator.balance()).toBeGreaterThanOrEqual(0);
  });

  async function open(
    creator: Awaited<ReturnType<typeof signUp>>,
    body: object = publicWager,
  ): Promise<string> {
    return (await creator.post('/wagers').send(body).expect(201)).body.id;
  }

  it('lets exactly one of two opponents accept', async () => {
    const creator = await signUp();
    const first = await signUp();
    const second = await signUp();
    const id = await open(creator);

    await creator.post(`/wagers/${id}/accept`).expect(409);
    const results = await Promise.all(
      [first, second].map((p) => p.post(`/wagers/${id}/accept`)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await first.balance()) + (await second.balance())).toBe(1950);
    await creator.post(`/wagers/${id}/cancel`).expect(409);
  });

  it('lets only one of accept and cancel win', async () => {
    const creator = await signUp();
    const opponent = await signUp();
    const id = await open(creator);

    const results = await Promise.all([
      opponent.post(`/wagers/${id}/accept`),
      creator.post(`/wagers/${id}/cancel`),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const accepted = results[0].status === 200;
    expect(await creator.balance()).toBe(accepted ? 950 : 1000);
    expect(await opponent.balance()).toBe(accepted ? 950 : 1000);
  });

  it('keeps private wagers to the group and the invited', async () => {
    const creator = await signUp();
    const friend = await signUp();
    const invited = await signUp();
    const outsider = await signUp();
    const { body: group } = await creator
      .post('/groups')
      .send({ name: 'League' })
      .expect(201);
    for (const user of [friend, invited]) {
      await user.post('/groups/join').send({ inviteCode: group.inviteCode });
    }
    const id = await open(creator, {
      visibility: 'private',
      stake: 250,
      groupId: group.id,
      invitedUserId: invited.userId,
    });

    await outsider.post(`/wagers/${id}/accept`).expect(404);
    await friend.post(`/wagers/${id}/accept`).expect(404);
    const key = randomUUID();
    await invited.post(`/wagers/${id}/accept`, key).expect(200);
    // A retry gets the same answer and stakes nothing more.
    await invited.post(`/wagers/${id}/accept`, key).expect(200);
    expect(await invited.balance()).toBe(750);
  });

  it('ranks a group, counting staked credits', async () => {
    const creator = await signUp();
    const friend = await signUp();
    const outsider = await signUp();
    const { body: group } = await creator
      .post('/groups')
      .send({ name: 'Board' })
      .expect(201);
    await friend.post('/groups/join').send({ inviteCode: group.inviteCode });
    await friend.balance();
    await open(creator);

    const board = await creator
      .get(`/leaderboards?groupId=${group.id}`)
      .expect(200);
    expect(board.body.total).toBe(2);
    expect(
      board.body.entries.map((e: { credits: number }) => e.credits),
    ).toEqual([1000, 1000]);
    await outsider.get(`/leaderboards?groupId=${group.id}`).expect(404);
    await creator.get('/leaderboards?limit=1').expect(200);
  });

  it('cancels once, by its creator only', async () => {
    const creator = await signUp();
    const other = await signUp();
    const { body: wager } = await creator
      .post('/wagers')
      .send(publicWager)
      .expect(201);
    expect(wager).toMatchObject({ status: 'open', gameweek: 38 });

    const board = await other.get('/wagers/public?gw=38&limit=100').expect(200);
    expect(board.body.wagers.map((w: { id: string }) => w.id)).toContain(
      wager.id,
    );

    await other.post(`/wagers/${wager.id}/cancel`).expect(403);
    const results = await Promise.all(
      [1, 2].map(() => creator.post(`/wagers/${wager.id}/cancel`)),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await creator.balance()).toBe(1000);
  });
});
