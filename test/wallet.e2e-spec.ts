import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { LedgerService } from '../src/modules/wagers/ledger.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deleteUsers } from './helpers.js';

describe('Wallet (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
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
    const signup = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email, password: 'correct-horse', displayName: 'Tester' })
      .expect(201);
    token = signup.body.accessToken;
    userId = signup.body.user.id;
  });

  afterAll(async () => {
    await deleteUsers(prisma, [email]);
    await app.close();
  });

  const get = (path: string) =>
    request(app.getHttpServer())
      .get(path)
      .set('Authorization', `Bearer ${token}`);

  it('grants 1,000 once and tops up once a week', async () => {
    await request(app.getHttpServer()).get('/wallet').expect(401);
    await Promise.all([get('/wallet'), get('/wallet'), get('/wallet')]);
    await get('/wallet').expect(200, { balance: 1000 });

    // Spend, then run the weekly job twice.
    await prisma.ledgerEntry.create({
      data: {
        userId,
        amount: -500,
        reason: 'stake',
        dedupeKey: `test:${userId}`,
      },
    });
    const ledger = new LedgerService(prisma);
    await ledger.topUp();
    await ledger.topUp();

    await get('/wallet').expect(200, { balance: 600 });
    const page = await get('/wallet/ledger?limit=2').expect(200);
    expect(page.body.total).toBe(3);
    expect(page.body.entries[0]).toMatchObject({
      amount: 100,
      reason: 'topup',
    });
  });

  it('refuses to change or delete the ledger', async () => {
    await expect(
      prisma.ledgerEntry.updateMany({
        where: { userId },
        data: { amount: 1_000_000 },
      }),
    ).rejects.toThrow('append-only');
    await expect(
      prisma.ledgerEntry.deleteMany({ where: { userId } }),
    ).rejects.toThrow('append-only');
  });
});
