import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  isoWeek,
  SIGNUP_GRANT,
  TOPUP_BELOW,
  WEEKLY_TOPUP,
} from './wallet.rules.js';

export type Tx = Prisma.TransactionClient;

export interface Movement {
  userId: string;
  amount: number;
  reason: 'signup' | 'topup' | 'stake' | 'refund' | 'payout';
  wagerId?: string;
  dedupeKey: string;
}

/** The only code that writes ledger_entries. It only ever inserts. */
@Injectable()
export class LedgerService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Makes other spending by this user wait until the transaction ends.
   * NO KEY, or it deadlocks with inserts that reference the user.
   */
  async lockUser(tx: Tx, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR NO KEY UPDATE`;
  }

  /** The starting credits. Given the first time they're needed, and only once. */
  async ensureGrant(userId: string, db: Tx = this.prisma): Promise<void> {
    await db.ledgerEntry.createMany({
      data: {
        userId,
        amount: SIGNUP_GRANT,
        reason: 'signup',
        dedupeKey: `signup:${userId}`,
      },
      skipDuplicates: true,
    });
  }

  async balance(userId: string, db: Tx = this.prisma): Promise<number> {
    const { _sum } = await db.ledgerEntry.aggregate({
      where: { userId },
      _sum: { amount: true },
    });
    return _sum.amount ?? 0;
  }

  /** A repeat of the same movement fails on the unique key. */
  async record(tx: Tx, movement: Movement): Promise<void> {
    await tx.ledgerEntry.create({ data: movement });
  }

  /** Grants anyone missing one, then tops up low balances once a week. */
  async topUp(now = new Date()): Promise<{ toppedUp: number }> {
    const users = await this.prisma.user.findMany({ select: { id: true } });
    let toppedUp = 0;
    for (const { id } of users) {
      await this.prisma.$transaction(async (tx) => {
        await this.lockUser(tx, id);
        await this.ensureGrant(id, tx);
        if ((await this.balance(id, tx)) >= TOPUP_BELOW) return;
        const { count } = await tx.ledgerEntry.createMany({
          data: {
            userId: id,
            amount: WEEKLY_TOPUP,
            reason: 'topup',
            dedupeKey: `topup:${id}:${isoWeek(now)}`,
          },
          skipDuplicates: true,
        });
        toppedUp += count;
      });
    }
    return { toppedUp };
  }
}
