import type { PrismaService } from '../prisma/prisma.service.js';
import type { RedisService } from '../redis/redis.service.js';
import { HealthController } from './health.controller.js';

const controller = (ping: () => Promise<void>) =>
  new HealthController(
    { $queryRaw: async () => [] } as unknown as PrismaService,
    { ping } as unknown as RedisService,
  );

describe('HealthController', () => {
  it('is ok when Postgres and Redis answer', async () => {
    await expect(controller(async () => {}).check()).resolves.toEqual({
      status: 'ok',
    });
  });

  it('gives 503 when one of them fails', async () => {
    const down = controller(async () => {
      throw new Error('down');
    });

    await expect(down.check()).rejects.toMatchObject({ status: 503 });
  });
});
