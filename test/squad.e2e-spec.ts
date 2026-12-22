import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { type FplClient, FplHttpError } from '../src/modules/fpl/fpl.client.js';
import { ManagerSyncService } from '../src/modules/fpl/manager-sync.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Squad (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  // Random ids and a far-future season, so seeded data is never touched.
  const base = randomInt(100_000_000, 1_000_000_000);
  const season = '2999/00';
  const entryId = base;
  const email = `e2e-${randomUUID()}@example.com`;
  let token: string;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);

    const strength = { strengthOverallHome: 1, strengthOverallAway: 1 };
    const [home, away] = await Promise.all(
      ['AAA', 'BBB'].map((shortName, i) =>
        prisma.team.create({
          data: {
            code: base + i,
            fplId: base + i,
            name: shortName,
            shortName,
            ...strength,
          },
        }),
      ),
    );
    const gameweek = await prisma.gameweek.create({
      data: {
        season,
        number: 1,
        deadline: new Date(),
        isCurrent: false,
        isNext: false,
        finished: false,
        dataChecked: false,
      },
    });
    await prisma.fixture.create({
      data: {
        code: base,
        fplId: base,
        gameweekId: gameweek.id,
        homeTeamId: home.id,
        awayTeamId: away.id,
        homeDifficulty: 2,
        awayDifficulty: 5,
        started: false,
        finished: false,
      },
    });
    await prisma.player.create({
      data: {
        code: base,
        fplId: base,
        webName: 'Tester',
        position: 'MID',
        teamId: home.id,
        price: 61,
        status: 'a',
        news: '',
      },
    });

    const signup = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    token = signup.body.accessToken;
    userId = signup.body.user.id;
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    // Cascades to the manager's gameweeks and picks.
    await prisma.fplManager.deleteMany({ where: { fplEntryId: entryId } });
    await prisma.fixture.deleteMany({ where: { code: base } });
    await prisma.player.deleteMany({ where: { code: base } });
    await prisma.gameweek.deleteMany({ where: { season } });
    await prisma.team.deleteMany({
      where: { code: { in: [base, base + 1] } },
    });
    await app.close();
  });

  const getSquad = () =>
    request(app.getHttpServer())
      .get('/me/squad')
      .set('Authorization', `Bearer ${token}`);

  function syncWith(getPicks: () => Promise<unknown>) {
    const fpl = {
      getEntry: async () => ({
        id: entryId,
        name: 'Test XI',
        player_first_name: 'Never',
        summary_overall_points: 50,
        summary_overall_rank: 10,
        current_event: 1,
      }),
      getPicks,
      getHistory: async () => ({ current: [], chips: [] }),
    };
    return new ManagerSyncService(fpl as unknown as FplClient, prisma).sync(
      entryId,
    );
  }

  const picks = async () => ({
    active_chip: null,
    entry_history: {
      event: 1,
      points: 50,
      bank: 5,
      value: 1000,
      event_transfers_cost: 4,
    },
    picks: [
      {
        element: base,
        position: 1,
        multiplier: 2,
        is_captain: true,
        is_vice_captain: false,
      },
    ],
  });

  it('serves the synced squad to its verified owner', async () => {
    await request(app.getHttpServer()).get('/me/squad').expect(401);
    await getSquad().expect(404);

    await prisma.fplLink.create({
      data: {
        userId,
        fplEntryId: entryId,
        verifyCode: 'FMTEST22',
        codeExpiresAt: new Date(),
        status: 'verified',
      },
    });
    await getSquad().expect(200, { squad: null });

    // A team with no picks yet is saved without them.
    await syncWith(async () => {
      throw new FplHttpError('url', 404);
    });
    const empty = await getSquad().expect(200);
    expect(empty.body.squad).toMatchObject({ gameweek: null, picks: [] });

    // Twice: no duplicates.
    await syncWith(picks);
    await syncWith(picks);
    const full = await getSquad().expect(200);

    expect(full.body.squad).toMatchObject({
      teamName: 'Test XI',
      bank: 5,
      value: 1000,
      totalPoints: 50,
      overallRank: 10,
      gameweek: { number: 1, points: 50, transfersCost: 4, activeChip: null },
    });
    expect(full.body.squad.picks).toEqual([
      expect.objectContaining({
        name: 'Tester',
        club: 'AAA',
        isCaptain: true,
        nextFixtures: [
          {
            gameweek: 1,
            opponent: 'BBB',
            home: true,
            difficulty: 2,
            kickoff: null,
          },
        ],
      }),
    ]);
    expect(JSON.stringify(full.body)).not.toContain('Never');
  });

  it('searches, compares and checks transfers', async () => {
    const call = (path: string) =>
      request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${token}`);
    const player = await prisma.player.findUniqueOrThrow({
      where: { code: base },
    });

    const list = await call('/players?position=MID&limit=2').expect(200);
    expect(list.body.total).toBeGreaterThan(0);
    await call('/players?limit=1000').expect(400);
    await call(`/players/compare?ids=${player.id}`).expect(400);
    await call(`/players/compare?ids=${player.id},2147483000`).expect(404);

    await request(app.getHttpServer())
      .post('/simulate/transfer')
      .set('Authorization', `Bearer ${token}`)
      .send({ outPlayerId: 'x' })
      .expect(400);
  });

  it('serves the briefing the worker calculated', async () => {
    const briefing = () =>
      request(app.getHttpServer())
        .get('/me/briefing?gw=1')
        .set('Authorization', `Bearer ${token}`);

    const before = await briefing().expect(200);
    expect(before.body).toMatchObject({ rating: null, captain: null });

    await request(app.getHttpServer())
      .get('/me/briefing?gw=99')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });
});
