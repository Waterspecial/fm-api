import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { ConfigService } from '../config/config.service.js';

// Counts one hit and starts the window on the first, atomically.
const HIT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }
`;

/** The API's own Redis connection, for rate limits and the health check. */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;

  constructor(config: ConfigService) {
    this.client = new Redis(config.env.REDIS_URL, {
      // Give up quickly: a request must never wait for Redis to come back.
      commandTimeout: 500,
      maxRetriesPerRequest: 1,
    });
    // Without a listener, ioredis prints every reconnect attempt.
    this.client.on('error', (error: Error) =>
      this.logger.debug(`Redis: ${error.message}`),
    );
  }

  async hit(key: string, windowMs: number) {
    const [count, ttlMs] = (await this.client.eval(HIT, 1, key, windowMs)) as [
      number,
      number,
    ];
    return { count, ttlMs };
  }

  async ping(): Promise<void> {
    await this.client.ping();
  }

  onModuleDestroy() {
    this.client.disconnect();
  }
}
