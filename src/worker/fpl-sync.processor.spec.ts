import type { Job } from 'bullmq';
import { FplHttpError } from '../modules/fpl/fpl.client.js';
import type { FplSyncService } from '../modules/fpl/fpl-sync.service.js';
import type { ManagerSyncService } from '../modules/fpl/manager-sync.service.js';
import type { LiveSyncService } from '../modules/fpl/live-sync.service.js';
import type { ProjectionsService } from '../modules/projections/projections.service.js';
import type { RecommendationsService } from '../modules/projections/recommendations.service.js';
import { FplSyncProcessor } from './fpl-sync.processor.js';
import type { ManagerSyncQueue } from './manager-sync.queue.js';

const counts = {
  teams: 20,
  players: 672,
  gameweeks: 38,
  fixtures: 380,
  currentGameweek: 10,
};

// Only the field the processor reads.
const job = (name: string) => ({ name }) as Job;

describe('FplSyncProcessor', () => {
  let syncAll: ReturnType<typeof vi.fn>;
  let processor: FplSyncProcessor;
  let syncManager: ReturnType<typeof vi.fn>;
  let addAllLinked: ReturnType<typeof vi.fn>;
  let markMissing: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // A fake sync service: never calls FPL or the database.
    syncAll = vi.fn().mockResolvedValue(counts);
    syncManager = vi.fn();
    addAllLinked = vi.fn();
    markMissing = vi.fn();
    processor = new FplSyncProcessor(
      { syncAll } as unknown as FplSyncService,
      { sync: syncManager } as unknown as ManagerSyncService,
      { addAllLinked, markMissing } as unknown as ManagerSyncQueue,
      {} as LiveSyncService,
      { recalculate: vi.fn() } as unknown as ProjectionsService,
      { recalculateForEntry: vi.fn() } as unknown as RecommendationsService,
    );
  });

  it('runs syncAll once for a sync job and returns its counts', async () => {
    await expect(processor.process(job('sync'))).resolves.toEqual(counts);
    expect(syncAll).toHaveBeenCalledTimes(1);
    expect(addAllLinked).toHaveBeenCalledTimes(1);
  });

  it('syncs one manager for a sync-manager job', async () => {
    await processor.process({
      name: 'sync-manager',
      data: { fplEntryId: 42 },
    } as Job);

    expect(syncManager).toHaveBeenCalledWith(42);
    expect(syncAll).not.toHaveBeenCalled();
  });

  it('marks a team FPL does not have, without retrying', async () => {
    syncManager.mockRejectedValue(new FplHttpError('url', 404));

    await expect(
      processor.process({
        name: 'sync-manager',
        data: { fplEntryId: 42 },
      } as Job),
    ).resolves.toBe('entry_not_found');
    expect(markMissing).toHaveBeenCalledWith(42);
  });

  it('rejects an unknown job without syncing', async () => {
    await expect(processor.process(job('oops'))).rejects.toThrow(
      'Unknown job "oops"',
    );
    expect(syncAll).not.toHaveBeenCalled();
  });

  it('lets a failed sync fail the job', async () => {
    syncAll.mockRejectedValue(new Error('FPL is down'));

    await expect(processor.process(job('sync'))).rejects.toThrow('FPL is down');
  });
});
