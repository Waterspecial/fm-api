import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { PrismaService } from '../prisma/prisma.service.js';
import { SkipRateLimit } from '../rate-limit/rate-limit.decorator.js';
import { RedisService } from '../redis/redis.service.js';

const TIMEOUT_MS = 2_000;

/** For the platform's health checks. Public, and says nothing about why. */
@ApiExcludeController()
@SkipRateLimit()
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check(): Promise<{ status: 'ok' }> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
    });
    try {
      await Promise.race([
        Promise.all([this.prisma.$queryRaw`SELECT 1`, this.redis.ping()]),
        timeout,
      ]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException();
    } finally {
      clearTimeout(timer);
    }
  }
}
