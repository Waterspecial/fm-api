import { z } from 'zod';

// Trimmed and lowercased before the format check, so " A@x.com " is valid.
const email = z
  .string({ error: 'is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'must be a valid email' }));

export const signupSchema = z.object({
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
});

export const loginSchema = z.object({
  email,
  // No length rules at login, so the error doesn't hint at the password policy.
  password: z.string({ error: 'is required' }).min(1, 'is required').max(128),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string({ error: 'is required' }).min(1, 'is required'),
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
