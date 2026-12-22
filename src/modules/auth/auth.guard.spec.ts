import { type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard } from './auth.guard.js';

const SECRET = 'test-secret-that-is-at-least-32-characters-long';

// A fake ExecutionContext around a plain request object.
function contextFor(authorization?: string) {
  const request: Record<string, unknown> = { headers: { authorization } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('AuthGuard', () => {
  const jwt = new JwtService({
    secret: SECRET,
    signOptions: { expiresIn: 900 },
  });
  const guard = new AuthGuard(jwt);

  it('lets a valid token through and puts the user id on the request', async () => {
    const token = await jwt.signAsync({ sub: 'user-1' });
    const { context, request } = contextFor(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ userId: 'user-1' });
  });

  it.each([
    ['no header', undefined],
    ['no Bearer prefix', 'some-token'],
    ['an empty token', 'Bearer '],
    ['a garbage token', 'Bearer not-a-jwt'],
  ])('throws 401 for %s', async (_, header) => {
    await expect(guard.canActivate(contextFor(header).context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('throws 401 for a token signed with another secret', async () => {
    const other = new JwtService({
      secret: 'another-secret-that-is-also-32-characters-long',
    });
    const token = await other.signAsync({ sub: 'user-1' });

    await expect(
      guard.canActivate(contextFor(`Bearer ${token}`).context),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('throws 401 for an expired token', async () => {
    // Issued 20 minutes ago with a 15-minute lifetime.
    const iat = Math.floor(Date.now() / 1000) - 20 * 60;
    const token = await jwt.signAsync({ sub: 'user-1', iat });

    await expect(
      guard.canActivate(contextFor(`Bearer ${token}`).context),
    ).rejects.toThrow(UnauthorizedException);
  });
});
