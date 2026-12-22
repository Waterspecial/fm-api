import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { type FplClient, FplHttpError } from '../src/modules/fpl/fpl.client.js';
import { ScoreService } from '../src/modules/fpl/score.service.js';
import { LedgerService } from '../src/modules/wagers/ledger.service.js';
import { SettlementService } from '../src/modules/wagers/settlement.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteUsers } from './helpers.js';

describe('Settlement (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  // The latest season, which is the only one that gets settled.
  const season = '3000/01';
  let gameweekId: number;

  // entry id -> [points, hit cost], or an HTTP status FPL answers with.
  const fplScores = new Map<number, [number, number] | number>();
  const fpl = {
    getPicks: async (entryId: number) => {
      const result = fplScores.get(entryId)!;
      if (typeof result === 'number') throw new FplHttpError('url', result);
      return {
        active_chip: null,
        entry_history: {
          event: 37,
          points: result[0],
          event_transfers_cost: result[1],
          bank: 0,
          value: 1000,
        },
        picks: [],
      };
    },
  } as unknown as FplClient;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
    const gameweek = await prisma.gameweek.create({
      data: {
        season,
        number: 37,
        deadline: new Date(Date.now() + 30 * 60 * 1000),
        isCurrent: false,
        isNext: false,
        finished: false,
        dataChecked: false,
      },
    });
    gameweekId = gameweek.id;
  });

  afterAll(async () => {
    await deleteUsers(prisma, emails);
    await prisma.gameweek.deleteMany({ where: { season } });
    await app.close();
  });

  async function signUp(result: [number, number] | number) {
    const email = `e2e-${randomUUID()}@example.com`;
    emails.push(email);
    const server = app.getHttpServer();
    const { body } = await request(server)
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    const fplEntryId = randomInt(1_000_000_000, 2_000_000_000);
    fplScores.set(fplEntryId, result);
    await prisma.fplLink.create({
      data: {
        userId: body.user.id,
        fplEntryId,
        verifyCode: 'FMTEST22',
        codeExpiresAt: new Date(),
        status: 'verified',
      },
    });
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const post = (path: string) =>
      request(server).post(path).set(auth).set('Idempotency-Key', randomUUID());
    const balance = async () =>
      (await request(server).get('/wallet').set(auth)).body.balance as number;
    return { post, balance, fplEntryId };
  }

  type User = Awaited<ReturnType<typeof signUp>>;

  async function wager(creator: User, opponent?: User): Promise<string> {
    const { body } = await creator
      .post('/wagers')
      .send({ visibility: 'public', stake: 50 })
      .expect(201);
    if (opponent) {
      await opponent.post(`/wagers/${body.id}/accept`).expect(200);
    }
    return body.id;
  }

  const status = async (id: string) =>
    (await prisma.wager.findUniqueOrThrow({ where: { id } })).status;

  it('pays each wager exactly once, from final scores', async () => {
    // The winner has fewer points but no hit.
    const winner = await signUp([60, 0]);
    const loser = await signUp([62, 4]);
    const tieA = await signUp([50, 0]);
    const tieB = await signUp([54, 4]);
    const noTeam = await signUp(404);
    const other = await signUp([10, 0]);
    const down = await signUp(503);
    const waiting = await signUp([10, 0]);
    const alone = await signUp([10, 0]);

    const won = await wager(winner, loser);
    const tied = await wager(tieA, tieB);
    const missing = await wager(noTeam, other);
    const stuck = await wager(down, waiting);
    const unaccepted = await wager(alone);

    const service = new SettlementService(
      prisma,
      new LedgerService(prisma),
      new ScoreService(fpl, prisma),
    );

    // Past the deadline, but the scores aren't final: nothing is paid.
    await prisma.gameweek.update({
      where: { id: gameweekId },
      data: { deadline: new Date(Date.now() - 1000) },
    });
    await service.run();
    expect(await status(unaccepted)).toBe('expired');
    expect(await status(won)).toBe('live');
    expect(await alone.balance()).toBe(1000);
    expect(await winner.balance()).toBe(950);

    await prisma.gameweek.update({
      where: { id: gameweekId },
      data: { dataChecked: true },
    });
    await service.run();
    await service.run();

    expect(await status(won)).toBe('settled');
    expect(await winner.balance()).toBe(1050);
    expect(await loser.balance()).toBe(950);
    expect(await status(tied)).toBe('settled');
    expect([await tieA.balance(), await tieB.balance()]).toEqual([1000, 1000]);
    expect(await status(missing)).toBe('cancelled');
    expect([await noTeam.balance(), await other.balance()]).toEqual([
      1000, 1000,
    ]);
    // FPL down: left for next time, never guessed.
    expect(await status(stuck)).toBe('live');
    expect(await down.balance()).toBe(950);

    const result = await prisma.settlement.findUniqueOrThrow({
      where: { wagerId: won },
    });
    expect(result).toMatchObject({ creatorScore: 60, opponentScore: 58 });
  });
});
