import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { FPL_QUEUE, SYNC_MANAGER_JOB } from '../common/queues.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Queues squad syncs. One job per entry, so one failure doesn't stop the rest. */
@Injectable()
export class ManagerSyncQueue {
  constructor(
    @InjectQueue(FPL_QUEUE) private readonly queue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  async add(fplEntryId: number): Promise<void> {
    await this.queue.add(
      SYNC_MANAGER_JOB,
      { fplEntryId },
      {
        jobId: `manager-${fplEntryId}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        // A kept job would make BullMQ ignore the next one with the same id.
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }

  async addAllLinked(): Promise<void> {
    const links = await this.prisma.fplLink.findMany({
      // Not `not` alone: that would also drop the rows with no failure.
      where: {
        OR: [
          { failureReason: null },
          { failureReason: { not: 'entry_not_found' } },
        ],
      },
      select: { fplEntryId: true },
      distinct: ['fplEntryId'],
    });
    for (const link of links) {
      await this.add(link.fplEntryId);
    }
  }

  /** FPL has no such team: say so on the links that chose it. */
  async markMissing(fplEntryId: number): Promise<void> {
    await this.prisma.fplLink.updateMany({
      where: { fplEntryId, status: { not: 'verified' } },
      data: { status: 'failed', failureReason: 'entry_not_found' },
    });
  }
}
