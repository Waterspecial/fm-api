import { createHash } from 'node:crypto';
import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import { ConfigService } from '../config/config.service.js';
import { RedisService } from '../redis/redis.service.js';
import {
  DEFAULT_RULES,
  RATE_LIMIT,
  type Rule,
} from './rate-limit.decorator.js';

const WARN_EVERY_MS = 30_000;

/** Counts requests in Redis, so every API instance shares the limits. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);
  private warnedAt = 0;

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!this.config.env.RATE_LIMITS_ENABLED) return true;

    const own = this.reflector.getAllAndOverride<Rule[] | undefined>(
      RATE_LIMIT,
      [context.getHandler(), context.getClass()],
    );
    // Routes with their own rules get their own counters; the rest share one.
    const scope = own
      ? `${context.getClass().name}.${context.getHandler().name}`
      : 'default';
    const request = context.switchToHttp().getRequest<Request>();
    const prefix = this.config.env.NODE_ENV === 'test' ? 'rl-test' : 'rl';

    for (const rule of own ?? DEFAULT_RULES) {
      const who = await this.identify(request, rule.by);
      if (!who) continue;

      let hit: { count: number; ttlMs: number };
      try {
        hit = await this.redis.hit(
          `${prefix}:${scope}:${who}`,
          rule.windowSeconds * 1000,
        );
      } catch (error) {
        // Redis down: serve the request rather than take the app down with it.
        this.warn((error as Error).message);
        return true;
      }

      if (hit.count > rule.limit) {
        context
          .switchToHttp()
          .getResponse<Response>()
          .setHeader('Retry-After', Math.ceil(hit.ttlMs / 1000));
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Too many requests. Try again later',
            error: 'Too Many Requests',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }

  private async identify(request: Request, by: Rule['by']) {
    if (by === 'email') {
      const email = (request.body as { email?: unknown } | undefined)?.email;
      if (typeof email !== 'string') return null;
      // Hashed, so addresses never appear in Redis.
      const hash = createHash('sha256')
        .update(email.trim().toLowerCase())
        .digest('hex');
      return `email:${hash}`;
    }
    if (by === 'user') {
      const [type, token] = request.headers.authorization?.split(' ') ?? [];
      if (type === 'Bearer' && token) {
        try {
          const { sub } = await this.jwt.verifyAsync<{ sub: string }>(token);
          return `user:${sub}`;
        } catch {
          // A bad token counts against the IP.
        }
      }
    }
    const header = this.config.env.CLIENT_IP_HEADER;
    return `ip:${(header && request.headers[header]) || request.ip}`;
  }

  private warn(reason: string) {
    if (Date.now() - this.warnedAt < WARN_EVERY_MS) return;
    this.warnedAt = Date.now();
    this.logger.warn(`Rate limits are off, Redis failed: ${reason}`);
  }
}
