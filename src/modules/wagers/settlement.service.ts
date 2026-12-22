import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ScoreService } from '../fpl/score.service.js';
import { LedgerService, type Tx } from './ledger.service.js';

/** Moves wagers on at the deadline and pays out. Worker only: no endpoint. */
@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly scores: ScoreService,
  ) {}

  async run(now = new Date()) {
    const expired = await this.expire(now);
    await this.prisma.wager.updateMany({
      where: { status: 'matched', ...pastDeadline(now) },
      data: { status: 'live' },
    });
    const settled = await this.settleFinished();
    return { expired, settled };
  }

  /** Nobody accepted in time: refund the creator. */
  private async expire(now: Date): Promise<number> {
    const open = await this.prisma.wager.findMany({
      where: { status: 'open', ...pastDeadline(now) },
      select: { id: true },
    });
    let expired = 0;
    for (const { id } of open) {
      await this.prisma.$transaction(async (tx) => {
        const wager = await this.lock(tx, id);
        if (wager.status !== 'open') return; // cancelled or accepted just now
        await this.refund(tx, wager, 'expired');
        expired++;
      });
    }
    return expired;
  }

  private async settleFinished(): Promise<number> {
    // FPL only serves the current season's picks, under this season's ids.
    const latest = await this.prisma.gameweek.findFirst({
      orderBy: { season: 'desc' },
      select: { season: true },
    });
    const wagers = await this.prisma.wager.findMany({
      where: {
        status: 'live',
        gameweek: { dataChecked: true, season: latest?.season },
      },
      include: { gameweek: true, participants: true },
    });

    let settled = 0;
    for (const wager of wagers) {
      // One wager failing (FPL down, odd data) must not stop the others.
      try {
        const side = (name: string) =>
          wager.participants.find((p) => p.side === name)!;
        const creator = side('creator');
        const opponent = side('opponent');
        const [a, b] = [
          await this.scores.score(creator.fplEntryId, wager.gameweek),
          await this.scores.score(opponent.fplEntryId, wager.gameweek),
        ];

        await this.prisma.$transaction(async (tx) => {
          const current = await this.lock(tx, wager.id);
          if (current.status !== 'live') return;
          if (!a || !b) {
            await this.refund(tx, current, 'cancelled');
            return;
          }
          const winnerId =
            a.score === b.score
              ? null
              : a.score > b.score
                ? creator.userId
                : opponent.userId;
          await tx.settlement.create({
            data: {
              wagerId: wager.id,
              winnerId,
              creatorScore: a.score,
              opponentScore: b.score,
              creatorSnapshotId: a.snapshotId,
              opponentSnapshotId: b.snapshotId,
            },
          });
          if (winnerId) {
            await this.ledger.record(tx, {
              userId: winnerId,
              amount: wager.stake * 2,
              reason: 'payout',
              wagerId: wager.id,
              dedupeKey: `payout:${wager.id}:${winnerId}`,
            });
            await tx.wager.update({
              where: { id: wager.id },
              data: { status: 'settled' },
            });
          } else {
            await this.refund(tx, current, 'settled');
          }
          settled++;
        });
      } catch (error) {
        this.logger.error(
          `Wager ${wager.id} not settled: ${(error as Error).message}`,
        );
      }
    }
    return settled;
  }

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM wagers WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.wager.findUniqueOrThrow({
      where: { id },
      include: { participants: true },
    });
  }

  /** Every participant gets their stake back, and the wager is closed. */
  private async refund(
    tx: Tx,
    wager: { id: string; stake: number; participants: { userId: string }[] },
    status: 'expired' | 'cancelled' | 'settled',
  ): Promise<void> {
    for (const { userId } of wager.participants) {
      await this.ledger.record(tx, {
        userId,
        amount: wager.stake,
        reason: 'refund',
        wagerId: wager.id,
        dedupeKey: `refund:${wager.id}:${userId}`,
      });
    }
    await tx.wager.update({ where: { id: wager.id }, data: { status } });
  }
}

// FPL can move a deadline, so both the saved one and the current one count.
function pastDeadline(now: Date) {
  return {
    OR: [{ expiresAt: { lte: now } }, { gameweek: { deadline: { lte: now } } }],
  };
}
