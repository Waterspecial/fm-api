import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

// Trimmed and lowercased before the format check, so " A@x.com " is valid.
const email = z
  .string({ error: 'is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'must be a valid email' }));

export const signupSchema = z
  .object({
    email,
    // Not trimmed: spaces are part of a password. The max stops huge inputs slowing argon2.
    password: z
      .string({ error: 'is required' })
      .min(8, 'must be at least 8 characters')
      .max(128, 'must be at most 128 characters'),
    displayName: z
      .string({ error: 'is required' })
      .trim()
      .min(1, 'is required')
      .max(40, 'must be at most 40 characters'),
  })
  .register(apiSchemas, { id: 'SignupRequest' });

export const loginSchema = z
  .object({
    email,
    // No length rules at login, so the error doesn't hint at the password policy.
    password: z.string({ error: 'is required' }).min(1, 'is required').max(128),
  })
  .register(apiSchemas, { id: 'LoginRequest' });

export const refreshTokenSchema = z
  .object({
    refreshToken: z.string({ error: 'is required' }).min(1, 'is required'),
  })
  .register(apiSchemas, { id: 'RefreshTokenRequest' });

// Responses. Only described in openapi.json, not checked at runtime.

/** What the API returns about a user. Never includes the password hash. */
export const publicUserSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    displayName: z.string(),
  })
  .register(apiSchemas, { id: 'PublicUser' });

export const authTokensSchema = z
  .object({
    accessToken: z.string(),
    refreshToken: z.string(),
    user: publicUserSchema,
  })
  .register(apiSchemas, { id: 'AuthTokens' });

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type PublicUser = z.infer<typeof publicUserSchema>;
export type AuthTokens = z.infer<typeof authTokensSchema>;
