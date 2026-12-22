import { createHash, randomBytes } from 'node:crypto';

/** Access tokens (JWTs) last 15 minutes, in seconds. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Refresh tokens last 1 day; each refresh starts a new day. */
export const REFRESH_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

/** A new refresh token: 32 random bytes as URL-safe text (not a JWT, so it can be revoked). */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/** SHA-256 of a refresh token. Only this is stored, so a database leak leaks no working tokens. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
