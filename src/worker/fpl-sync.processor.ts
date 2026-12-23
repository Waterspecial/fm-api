import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { FplHttpError } from '../modules/fpl/fpl.client.js';
import { FplSyncService } from '../modules/fpl/fpl-sync.service.js';
import {
  FPL_QUEUE,
  FPL_SYNC_JOB,
  SYNC_LIVE_JOB,
  SYNC_MANAGER_JOB,
  type SyncManagerData,
} from '../common/queues.js';
import { LiveSyncService } from '../modules/fpl/live-sync.service.js';
import { ManagerSyncService } from '../modules/fpl/manager-sync.service.js';
import { ProjectionsService } from '../modules/projections/projections.service.js';
import { RecommendationsService } from '../modules/projections/recommendations.service.js';
import { ManagerSyncQueue } from './manager-sync.queue.js';

@Processor(FPL_QUEUE, { concurrency: 1 })
export class FplSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(FplSyncProcessor.name);

  constructor(
    private readonly sync: FplSyncService,
    private readonly managers: ManagerSyncService,
    private readonly managerQueue: ManagerSyncQueue,
    private readonly live: LiveSyncService,
    private readonly projections: ProjectionsService,
    private readonly recommendations: RecommendationsService,
  ) {
    super();
  }

  // BullMQ calls this for every job. Whatever it returns is saved on the
  // job in Redis. If it throws, the job is marked as failed.
  async process(job: Job) {
    switch (job.name) {
      case FPL_SYNC_JOB: {
        const counts = await this.sync.syncAll();
        await this.projections.recalculate();
        // Refresh squads against the data we just saved.
        await this.managerQueue.addAllLinked();
        return counts;
      }
      case SYNC_LIVE_JOB:
        return this.live.sync();
      case SYNC_MANAGER_JOB: {
        const { fplEntryId } = job.data as SyncManagerData;
        try {
          const synced = await this.managers.sync(fplEntryId);
          await this.recommendations.recalculateForEntry(fplEntryId);
          return synced;
        } catch (error) {
          if (error instanceof FplHttpError && error.status === 404) {
            await this.managerQueue.markMissing(fplEntryId);
            return 'entry_not_found';
          }
          throw error;
        }
      }
      default:
        throw new Error(`Unknown job "${job.name}" on the ${FPL_QUEUE} queue`);
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    this.logger.error(
      `Job ${job?.name} (id ${job?.id}) failed: ${error.message}`,
    );
  }
}
