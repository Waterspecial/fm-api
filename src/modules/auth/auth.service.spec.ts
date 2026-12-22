import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { hashToken } from './tokens.js';

const SECRET = 'test-secret-that-is-at-least-32-characters-long';

// A fake Prisma: only the calls AuthService makes. No database.
function fakePrisma() {
  const prisma = {
    user: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
    refreshToken: {
      create: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn(),
    },
    // Runs the callback straight away, with this same fake as `tx`.
    $transaction: vi.fn((fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  return prisma;
}

const user = {
  id: 'user-1',
  email: 'test@example.com',
  displayName: 'Tester',
};

describe('AuthService', () => {
  let prisma: ReturnType<typeof fakePrisma>;
  let jwt: JwtService;
  let service: AuthService;

  beforeEach(() => {
    prisma = fakePrisma();
    // A real JwtService, so we check real tokens.
    jwt = new JwtService({ secret: SECRET, signOptions: { expiresIn: 900 } });
    service = new AuthService(prisma as unknown as PrismaService, jwt);
  });

  describe('signup', () => {
    beforeEach(() => {
      // Echo back what was saved, with an id, like the database would.
      prisma.user.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'user-1', ...data }),
      );
    });

    it('saves an argon2id hash and a lowercase email, never the password', async () => {
      await service.signup({
        email: '  Test@Example.COM ',
        password: 'correct-horse',
        displayName: ' Tester ',
      });

      const { data } = prisma.user.create.mock.calls[0][0];
      expect(data.email).toBe('test@example.com');
      expect(data.displayName).toBe('Tester');
      expect(data.passwordHash).toMatch(/^\$argon2id\$/);
      expect(data.passwordHash).not.toContain('correct-horse');
      expect(await argon2.verify(data.passwordHash, 'correct-horse')).toBe(
        true,
      );
    });

    it('returns an access token for the user, a refresh token and no hash', async () => {
      const result = await service.signup({
        email: 'test@example.com',
        password: 'correct-horse',
        displayName: 'Tester',
      });

      const payload = await jwt.verifyAsync(result.accessToken);
      expect(payload.sub).toBe('user-1');
      expect(payload.exp - payload.iat).toBe(900);

      expect(result.refreshToken).toMatch(/^[\w-]{43}$/);
      expect(result.user).toEqual({
        id: 'user-1',
        email: 'test@example.com',
        displayName: 'Tester',
      });
      expect(result.user).not.toHaveProperty('passwordHash');
    });

    it('stores only the hash of the refresh token, valid for 1 day', async () => {
      const result = await service.signup({
        email: 'test@example.com',
        password: 'correct-horse',
        displayName: 'Tester',
      });

      const { data } = prisma.refreshToken.create.mock.calls[0][0];
      expect(data.userId).toBe('user-1');
      expect(data.tokenHash).toBe(hashToken(result.refreshToken));
      expect(data.tokenHash).not.toBe(result.refreshToken);

      const hours = (data.expiresAt.getTime() - Date.now()) / 3_600_000;
      expect(hours).toBeCloseTo(24, 1);
    });

    it('throws 409 when the email is taken', async () => {
      prisma.user.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.signup({
          email: 'taken@example.com',
          password: 'correct-horse',
          displayName: 'Tester',
        }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('passes on other database errors unchanged', async () => {
      prisma.user.create.mockRejectedValue(new Error('connection lost'));

      await expect(
        service.signup({
          email: 'test@example.com',
          password: 'correct-horse',
          displayName: 'Tester',
        }),
      ).rejects.toThrow('connection lost');
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: 'user-1',
        email: 'test@example.com',
        displayName: 'Tester',
        passwordHash: await argon2.hash('correct-horse'),
      });
    });

    it('returns tokens for the right password, looking up the lowercase email', async () => {
      const result = await service.login({
        email: ' TEST@example.com',
        password: 'correct-horse',
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@example.com' },
      });
      expect((await jwt.verifyAsync(result.accessToken)).sub).toBe('user-1');
      expect(prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });

    it('throws 401 for a wrong password', async () => {
      await expect(
        service.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toThrow(new UnauthorizedException('Wrong email or password'));
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('throws the same 401 for an unknown email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'nobody@example.com', password: 'whatever' }),
      ).rejects.toThrow(new UnauthorizedException('Wrong email or password'));
    });
  });

  describe('refresh', () => {
    beforeEach(() => {
      prisma.refreshToken.findUniqueOrThrow.mockResolvedValue({ user });
    });

    it('revokes the old token, only if active and unexpired, by its hash', async () => {
      await service.refresh('old-token');

      const { where, data } = prisma.refreshToken.updateMany.mock.calls[0][0];
      expect(where.tokenHash).toBe(hashToken('old-token'));
      expect(where.revokedAt).toBeNull();
      expect(where.expiresAt.gt).toBeInstanceOf(Date);
      expect(data.revokedAt).toBeInstanceOf(Date);
    });

    it('returns a new pair and saves the new token in the same transaction', async () => {
      const result = await service.refresh('old-token');

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect((await jwt.verifyAsync(result.accessToken)).sub).toBe('user-1');
      expect(result.refreshToken).not.toBe('old-token');
      expect(result.user).toEqual(user);

      const { data } = prisma.refreshToken.create.mock.calls[0][0];
      expect(data.tokenHash).toBe(hashToken(result.refreshToken));
    });

    it('throws 401 when the token is unknown, expired or already revoked', async () => {
      // The update matched no active row.
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.refresh('used-token')).rejects.toThrow(
        new UnauthorizedException('Invalid or expired refresh token'),
      );
      expect(prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('never passes the plain token to the database', async () => {
      await service.refresh('old-token');

      const calls = JSON.stringify([
        prisma.refreshToken.updateMany.mock.calls,
        prisma.refreshToken.findUniqueOrThrow.mock.calls,
        prisma.refreshToken.create.mock.calls,
      ]);
      expect(calls).not.toContain('old-token');
    });
  });

  describe('logout', () => {
    it('revokes the token by its hash', async () => {
      await service.logout('some-token');

      const { where, data } = prisma.refreshToken.updateMany.mock.calls[0][0];
      expect(where).toEqual({
        tokenHash: hashToken('some-token'),
        revokedAt: null,
      });
      expect(data.revokedAt).toBeInstanceOf(Date);
    });

    it('succeeds quietly when the token was already revoked or never existed', async () => {
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.logout('unknown-token')).resolves.toBeUndefined();
    });
  });

  describe('getUser', () => {
    it('returns the public fields only', async () => {
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(service.getUser('user-1')).resolves.toEqual(user);
      expect(prisma.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'user-1' },
        select: { id: true, email: true, displayName: true },
      });
    });

    it('throws 401 when the user no longer exists', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(service.getUser('gone')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
