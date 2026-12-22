import { SetMetadata } from '@nestjs/common';

export interface Rule {
  limit: number;
  windowSeconds: number;
  /** `user` falls back to the IP when signed out. */
  by: 'ip' | 'user' | 'email';
}

export const RATE_LIMIT = 'rate-limit';

/** Applies to every route without its own rules. */
export const DEFAULT_RULES: Rule[] = [
  { limit: 120, windowSeconds: 60, by: 'user' },
];

/** Replaces the default limit on a route. */
export const RateLimit = (...rules: Rule[]) => SetMetadata(RATE_LIMIT, rules);

export const SkipRateLimit = () => SetMetadata(RATE_LIMIT, []);
