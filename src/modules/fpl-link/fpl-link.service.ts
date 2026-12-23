import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import {
  FPL_LINK_QUEUE,
  FPL_QUEUE,
  SYNC_MANAGER_JOB,
  VERIFY_LINK_JOB,
  type VerifyLinkData,
} from '../../common/queues.js';
import { type FplLink, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { FplLinkResponse, LinkFailureReason } from './fpl-link.schemas.js';
import { CODE_TTL_MS, generateVerifyCode } from './verify-code.js';

// A check older than this is treated as stuck and may be queued again.
export const STUCK_AFTER_MS = 2 * 60 * 1000;

// BullMQ waits for Redis to come back, so give up ourselves.
export const QUEUE_TIMEOUT_MS = 3_000;

const ALREADY_VERIFIED = 'Your account already has a verified FPL ID';

/** The API side of linking. Writes fpl_links and queues checks; never calls FPL. */
@Injectable()
export class FplLinkService {
  private readonly logger = new Logger(FplLinkService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(FPL_LINK_QUEUE) private readonly queue: Queue<VerifyLinkData>,
    @InjectQueue(FPL_QUEUE) private readonly fplQueue: Queue,
  ) {}

  async start(userId: string, fplEntryId: number): Promise<FplLinkResponse> {
    // Anyone may view any team; only wagers need proof of ownership (ADR 0006).
    const previous = await this.prisma.fplLink.findUnique({
      where: { userId },
    });

    const data = {
      fplEntryId,
      verifyCode: generateVerifyCode(),
      codeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
      status: 'pending' as const,
      failureReason: null,
      checkedAt: null,
    };

    // The status filter means a verified link is never overwritten.
    const { count } = await this.prisma.fplLink.updateMany({
      where: { userId, status: { not: 'verified' } },
      data,
    });
    if (count === 0) {
      await this.create(userId, data);
    }
    // Advice worked out for the old team no longer applies.
    if (previous && previous.fplEntryId !== fplEntryId) {
      await this.prisma.recommendation.deleteMany({ where: { userId } });
    }
    await this.loadSquad(fplEntryId);
    return this.get(userId);
  }

  async requestVerify(userId: string): Promise<FplLinkResponse> {
    const link = await this.find(userId);
    if (link.status === 'verified') {
      throw new ConflictException(ALREADY_VERIFIED);
    }

    const now = new Date();
    const inProgress =
      link.status === 'checking' &&
      link.checkedAt !== null &&
      now.getTime() - link.checkedAt.getTime() < STUCK_AFTER_MS;
    if (inProgress) {
      return toResponse(link);
    }
    if (link.codeExpiresAt <= now) {
      throw new GoneException('The code has expired. Start again');
    }

    await this.prisma.fplLink.updateMany({
      where: {
        id: link.id,
        verifyCode: link.verifyCode,
        status: { not: 'verified' },
      },
      data: { status: 'checking', checkedAt: now, failureReason: null },
    });

    try {
      await this.enqueue({ linkId: link.id, verifyCode: link.verifyCode });
    } catch {
      // Put the link back, so the user can try again straight away.
      await this.prisma.fplLink.updateMany({
        where: { id: link.id, verifyCode: link.verifyCode, status: 'checking' },
        data: {
          status: link.status,
          checkedAt: link.checkedAt,
          failureReason: link.failureReason,
        },
      });
      throw new ServiceUnavailableException(
        'Verification is unavailable. Try again shortly',
      );
    }
    return this.get(userId);
  }

  async get(userId: string): Promise<FplLinkResponse> {
    return toResponse(await this.find(userId));
  }

  // If queueing fails, the 6-hourly sync picks the team up.
  private async loadSquad(fplEntryId: number): Promise<void> {
    try {
      await withTimeout(
        this.fplQueue.add(
          SYNC_MANAGER_JOB,
          { fplEntryId },
          {
            jobId: `manager-${fplEntryId}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 5_000 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        ),
      );
    } catch (error) {
      this.logger.warn(`Squad sync not queued: ${(error as Error).message}`);
    }
  }

  // One job per code: repeat taps are ignored, and a new code gets a new job.
  private async enqueue(data: VerifyLinkData): Promise<void> {
    await withTimeout(
      this.queue.add(VERIFY_LINK_JOB, data, {
        jobId: `${data.linkId}-${data.verifyCode}`,
      }),
    );
  }

  private async find(userId: string): Promise<FplLink> {
    const link = await this.prisma.fplLink.findUnique({ where: { userId } });
    if (!link) {
      throw new NotFoundException('You have not started linking an FPL ID');
    }
    return link;
  }

  private async create(
    userId: string,
    data: Omit<Prisma.FplLinkUncheckedCreateInput, 'userId'>,
  ): Promise<void> {
    try {
      await this.prisma.fplLink.create({ data: { userId, ...data } });
    } catch (error) {
      // P2002: the user already has a link, and it wasn't updatable (verified).
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(ALREADY_VERIFIED);
      }
      throw error;
    }
  }
}

function toResponse(link: FplLink): FplLinkResponse {
  return {
    fplEntryId: link.fplEntryId,
    status: link.status,
    verifyCode: link.status === 'verified' ? null : link.verifyCode,
    codeExpiresAt: link.codeExpiresAt.toISOString(),
    failureReason: link.failureReason as LinkFailureReason | null,
    checkedAt: link.checkedAt?.toISOString() ?? null,
    verifiedAt: link.verifiedAt?.toISOString() ?? null,
  };
}

async function withTimeout(task: Promise<unknown>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('Queue timed out')),
      QUEUE_TIMEOUT_MS,
    );
  });
  try {
    await Promise.race([task, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
