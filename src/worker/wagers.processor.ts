import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { TOPUP_JOB, WAGERS_QUEUE } from '../common/queues.js';
import { LedgerService } from '../modules/wagers/ledger.service.js';

@Processor(WAGERS_QUEUE, { concurrency: 1 })
export class WagersProcessor extends WorkerHost {
  private readonly logger = new Logger(WagersProcessor.name);

  constructor(private readonly ledger: LedgerService) {
    super();
  }

  async process(job: Job) {
    if (job.name === TOPUP_JOB) return this.ledger.topUp();
    throw new Error(`Unknown job "${job.name}" on the ${WAGERS_QUEUE} queue`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    this.logger.error(`Job ${job?.name} failed: ${error.message}`);
  }
}
