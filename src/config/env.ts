import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'])
    .default('development'),
  PORT: z.coerce
    .number({ error: 'must be a number' })
    .int()
    .min(1)
    .max(65535)
    .default(3000),
  DATABASE_URL: z
    .string({ error: 'is required' })
    .regex(/^postgres(ql)?:\/\//, 'must start with postgresql://'),
  REDIS_URL: z
    .string({ error: 'is required' })
    .regex(/^redis:\/\//, 'must start with redis://'),
  // Must end with "/" so paths like "fixtures/" are added after "api/".
  FPL_BASE_URL: z
    .url({ error: 'must be a URL' })
    .endsWith('/', 'must end with /')
    .default('https://fantasy.premierleague.com/api/'),
  // Optional: without a key, recommendations get template explanations.
  ANTHROPIC_API_KEY: z.preprocess(
    (value) => value || undefined,
    z.string().optional(),
  ),
  ANTHROPIC_MODEL: z.string().default('claude-haiku-5-5'),
  // How many proxies sit in front of the API (1 on Railway, 0 locally).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // Only tests switch this off.
  RATE_LIMITS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  // Signs the access tokens (JWTs). Changing it logs everyone out.
  JWT_SECRET: z
    .string({ error: 'is required' })
    .min(32, 'must be at least 32 characters'),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return result.data;
}
