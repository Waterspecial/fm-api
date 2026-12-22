import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import {
  FPL_LINK_QUEUE,
  VERIFY_LINK_ATTEMPTS,
  VERIFY_LINK_JOB,
  type VerifyLinkData,
} from '../common/queues.js';
import { Prisma } from '../generated/prisma/client.js';
import type { LinkFailureReason } from '../modules/fpl-link/fpl-link.schemas.js';
import { teamNameHasCode } from '../modules/fpl-link/verify-code.js';
import {
  FplClient,
  FplHttpError,
  isRetryable,
} from '../modules/fpl/fpl.client.js';
import { fplEntrySchema } from '../modules/fpl/fpl.schemas.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ManagerSyncQueue } from './manager-sync.queue.js';

type Result = 'verified' | LinkFailureReason | 'skipped';

/** Checks a user's FPL team name for their code. Writes only the result (ADR 0003). */
@Processor(FPL_LINK_QUEUE)
export class FplLinkVerifyProcessor extends WorkerHost {
  private readonly logger = new Logger(FplLinkVerifyProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly fpl: FplClient,
    private readonly managerQueue: ManagerSyncQueue,
  ) {
    super();
  }

  async process(job: Job<VerifyLinkData>): Promise<Result> {
    if (job.name !== VERIFY_LINK_JOB) {
      throw new Error(`Unknown job "${job.name}" on ${FPL_LINK_QUEUE}`);
    }

    const { linkId, verifyCode } = job.data;
    const link = await this.prisma.fplLink.findUnique({
      where: { id: linkId },
    });
    // The user may have started again since this job was queued.
    if (link?.status !== 'checking' || link.verifyCode !== verifyCode) {
      return 'skipped';
    }
    if (link.codeExpiresAt <= new Date()) {
      return this.fail(job.data, 'code_expired');
    }

    let teamName: string;
    try {
      const entry = await this.fpl.getEntry(link.fplEntryId);
      teamName = fplEntrySchema.parse(entry).name;
    } catch (error) {
      if (error instanceof FplHttpError && error.status === 404) {
        return this.fail(job.data, 'entry_not_found');
      }
      // A changed response shape or another 4xx won't fix itself on retry.
      const worthRetrying =
        !(error instanceof Error && error.name === 'ZodError') &&
        isRetryable(error);
      const lastAttempt = job.attemptsMade + 1 >= VERIFY_LINK_ATTEMPTS;
      if (worthRetrying && !lastAttempt) {
        throw error;
      }
      this.logger.error(`Link ${linkId}: ${(error as Error).name} from FPL`);
      return this.fail(job.data, 'fpl_unavailable');
    }

    if (!teamNameHasCode(teamName, verifyCode)) {
      return this.fail(job.data, 'code_not_found');
    }

    try {
      await this.save(job.data, {
        status: 'verified',
        verifiedAt: new Date(),
        failureReason: null,
      });
    } catch (error) {
      // P2002: another account verified this entry first.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return this.fail(job.data, 'already_linked');
      }
      throw error;
    }

    // Load the squad now. If queueing fails, the 6-hourly sync picks it up.
    try {
      await this.managerQueue.add(link.fplEntryId);
    } catch (error) {
      this.logger.warn(
        `Link ${linkId}: squad sync not queued: ${(error as Error).message}`,
      );
    }
    return 'verified';
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error) {
    this.logger.warn(`Job ${job?.name} (id ${job?.id}): ${error.message}`);
  }

  private async fail(
    data: VerifyLinkData,
    reason: LinkFailureReason,
  ): Promise<LinkFailureReason> {
    await this.save(data, { status: 'failed', failureReason: reason });
    return reason;
  }

  // Only updates the link if it's still waiting on this code.
  private async save(
    { linkId, verifyCode }: VerifyLinkData,
    data: Prisma.FplLinkUpdateManyMutationInput,
  ): Promise<void> {
    await this.prisma.fplLink.updateMany({
      where: { id: linkId, verifyCode, status: 'checking' },
      data,
    });
  }
}
