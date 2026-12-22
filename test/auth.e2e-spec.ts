import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hashToken } from '../src/modules/auth/tokens.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  // A fresh email per run, so the test never clashes with existing rows.
  const email = `e2e-${randomUUID()}@example.com`;
  const password = 'correct-horse';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Cascade deletes this user's refresh tokens too.
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('signs up, reads /me, refreshes, logs out, then the refresh fails', async () => {
    const server = app.getHttpServer();

    // Sign up with a mixed-case email.
    const signup = await request(server)
      .post('/auth/signup')
      .send({ email: email.toUpperCase(), password, displayName: 'Tester' })
      .expect(201);
    expect(signup.body.user).toEqual({
      id: expect.any(String),
      email,
      displayName: 'Tester',
    });

    // Only an argon2id hash and token hashes are stored.
    const saved = await prisma.user.findUniqueOrThrow({
      where: { email },
      include: { refreshTokens: true },
    });
    expect(saved.passwordHash).toMatch(/^\$argon2id\$/);
    expect(saved.refreshTokens).toHaveLength(1);
    expect(saved.refreshTokens[0].tokenHash).toBe(
      hashToken(signup.body.refreshToken),
    );

    // The same email in another case is taken.
    await request(server)
      .post('/auth/signup')
      .send({ email, password, displayName: 'Copy' })
      .expect(409);

    // /me with and without the access token.
    const me = await request(server)
      .get('/me')
      .set('Authorization', `Bearer ${signup.body.accessToken}`)
      .expect(200);
    expect(me.body).toEqual(signup.body.user);
    await request(server).get('/me').expect(401);
    await request(server)
      .get('/me')
      .set('Authorization', 'Bearer not-a-jwt')
      .expect(401);

    // Refresh swaps the token; the old one stops working.
    const refreshed = await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: signup.body.refreshToken })
      .expect(200);
    expect(refreshed.body.refreshToken).not.toBe(signup.body.refreshToken);
    await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: signup.body.refreshToken })
      .expect(401);

    // Log out, twice: both 204. Then the token can't refresh.
    for (let i = 0; i < 2; i++) {
      await request(server)
        .post('/auth/logout')
        .send({ refreshToken: refreshed.body.refreshToken })
        .expect(204);
    }
    await request(server)
      .post('/auth/refresh')
      .send({ refreshToken: refreshed.body.refreshToken })
      .expect(401);
  });

  it('logs in, and gives the same 401 for a wrong password and an unknown email', async () => {
    const server = app.getHttpServer();

    await request(server)
      .post('/auth/login')
      .send({ email, password })
      .expect(200);

    const wrongPassword = await request(server)
      .post('/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await request(server)
      .post('/auth/login')
      .send({ email: `nobody-${randomUUID()}@example.com`, password })
      .expect(401);
    expect(wrongPassword.body).toEqual(unknownEmail.body);
  });

  it('rejects an invalid sign-up with 400 and never echoes the password', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/signup')
      .send({ email: 'not-an-email', password: 'pw-123', displayName: '' })
      .expect(400);
    expect(JSON.stringify(response.body)).not.toContain('pw-123');
    expect(response.body.errors).toHaveLength(3);
  });
});
