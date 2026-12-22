import type { PrismaService } from '../../prisma/prisma.service.js';
import type { FplClient } from './fpl.client.js';
import { LiveSyncService } from './live-sync.service.js';

function setup(gameweeks: object[]) {
  const createMany = vi.fn();
  const update = vi.fn();
  const getLive = vi.fn().mockResolvedValue({
    elements: [7, 999].map((id) => ({
      id,
      stats: {
        total_points: 9,
        minutes: 90,
        bonus: 3,
        goals_scored: 1,
        assists: 0,
        clean_sheets: 1,
      },
    })),
  });
  const prisma = {
    gameweek: { findMany: vi.fn().mockResolvedValue(gameweeks), update },
    gameweekSnapshot: { deleteMany: vi.fn(), create: vi.fn() },
    player: { findMany: vi.fn().mockResolvedValue([{ id: 1, fplId: 7 }]) },
    playerGameweekStat: { deleteMany: vi.fn(), createMany },
    $transaction: vi.fn(),
  };
  const service = new LiveSyncService(
    { getLive } as unknown as FplClient,
    prisma as unknown as PrismaService,
  );
  return { service, getLive, createMany, update };
}

describe('LiveSyncService', () => {
  it('makes no FPL request when nothing is on', async () => {
    const { service, getLive } = setup([]);

    await service.sync();

    expect(getLive).not.toHaveBeenCalled();
  });

  it('stores known players and marks final scores once', async () => {
    const { service, createMany, update } = setup([
      { id: 5, number: 10, dataChecked: true },
    ]);

    await expect(service.sync()).resolves.toEqual({ gameweeks: [10] });

    expect(createMany.mock.calls[0][0].data).toEqual([
      expect.objectContaining({ playerId: 1, gameweekId: 5, points: 9 }),
    ]);
    expect(update).toHaveBeenCalledTimes(1);
  });
});
