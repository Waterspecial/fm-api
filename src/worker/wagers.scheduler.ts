import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { TOPUP_JOB, WAGERS_QUEUE } from '../common/queues.js';

const HOUR_MS = 60 * 60 * 1000;

@Injectable()
export class WagersScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(WAGERS_QUEUE) private readonly queue: Queue) {}

  async onApplicationBootstrap() {
    // Hourly, but the ledger allows only one top-up per user per week.
    await this.queue.upsertJobScheduler(
      'top-up',
      { every: HOUR_MS },
      { name: TOPUP_JOB },
    );
  }
}
