import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FplClient, FplHttpError } from './fpl.client.js';
import { fplPicksSchema } from './fpl.schemas.js';

export interface Score {
  snapshotId: number;
  /** Gameweek points minus transfer hits (ADR 0001). */
  score: number;
}

/** Final scores for settlement, stored so every result can be rechecked. */
@Injectable()
export class ScoreService {
  constructor(
    private readonly fpl: FplClient,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Call only once the gameweek is data_checked. Null if the manager had no
   * team that gameweek. Throws if FPL can't answer, so nothing is guessed.
   */
  async score(
    fplEntryId: number,
    gameweek: { id: number; number: number },
  ): Promise<Score | null> {
    const key = {
      fplEntryId_gameweekId: { fplEntryId, gameweekId: gameweek.id },
    };
    const saved = await this.prisma.settlementSnapshot.findUnique({
      where: key,
    });
    if (saved && saved.points !== null) {
      return {
        snapshotId: saved.id,
        score: saved.points - saved.transfersCost!,
      };
    }

    let raw: unknown;
    try {
      raw = await this.fpl.getPicks(fplEntryId, gameweek.number);
    } catch (error) {
      if (error instanceof FplHttpError && error.status === 404) return null;
      throw error;
    }

    // Saved as it arrived, then validated.
    const payload = raw as Prisma.InputJsonValue;
    await this.prisma.settlementSnapshot.upsert({
      where: key,
      update: { payload },
      create: { fplEntryId, gameweekId: gameweek.id, payload },
    });
    const { entry_history: history } = fplPicksSchema.parse(raw);
    if (history.event !== gameweek.number) {
      throw new Error(`FPL answered for gameweek ${history.event}`);
    }
    const { id } = await this.prisma.settlementSnapshot.update({
      where: key,
      data: {
        points: history.points,
        transfersCost: history.event_transfers_cost,
      },
    });
    return {
      snapshotId: id,
      score: history.points - history.event_transfers_cost,
    };
  }
}
