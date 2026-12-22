import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { Redis } from 'ioredis';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';

describe('Rate limits (e2e)', () => {
  const apps: INestApplication[] = [];

  async function start() {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    apps.push(app);
    return app;
  }

  async function clearCounters() {
    const redis = new Redis(process.env.REDIS_URL!);
    const keys = await redis.keys('rl-test:*');
    if (keys.length) await redis.del(keys);
    redis.disconnect();
  }

  const login = (
    app: INestApplication,
    email: string,
    forwardedFor = '1.1.1.1',
  ) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .set('X-Forwarded-For', forwardedFor)
      .send({ email, password: 'wrong-password' });

  beforeAll(() => {
    process.env.RATE_LIMITS_ENABLED = 'true';
  });

  beforeEach(clearCounters);

  afterAll(async () => {
    process.env.RATE_LIMITS_ENABLED = 'false';
    await clearCounters();
    await Promise.all(apps.map((app) => app.close()));
  });

  it('limits logins per email, shared between instances', async () => {
    const [first, second] = [await start(), await start()];
    const email = `nobody-${randomUUID()}@example.com`;

    for (let i = 0; i < 5; i++) {
      await login(i % 2 ? first : second, email).expect(401);
    }
    const blocked = await login(first, email.toUpperCase()).expect(429);

    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    await login(second, `other-${email}`).expect(401);
  });

  it('counts by the proxy header only when told to', async () => {
    process.env.CLIENT_IP_HEADER = 'x-real-ip';
    const app = await start();
    delete process.env.CLIENT_IP_HEADER;
    const from = (ip: string) =>
      login(app, `${randomUUID()}@example.com`).set('X-Real-IP', ip);

    for (let i = 0; i < 20; i++) await from('10.0.0.1');

    await from('10.0.0.1').expect(429);
    await from('10.0.0.2').expect(401);
  });

  it('ignores a forged X-Forwarded-For', async () => {
    const app = await start();

    for (let i = 0; i < 20; i++) {
      await login(app, `n${i}-${randomUUID()}@example.com`, `10.0.0.${i}`);
    }

    await login(app, 'one-more@example.com', '10.9.9.9').expect(429);
  });
});
