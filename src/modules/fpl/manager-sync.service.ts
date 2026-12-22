import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { freeTransfers } from '../../projections/transfers.js';
import { FplClient, FplHttpError } from './fpl.client.js';
import {
  type FplPicks,
  fplHistorySchema,
  fplManagerSchema,
  fplPicksSchema,
} from './fpl.schemas.js';

/**
 * Loads one manager's team and last picks. Unlike the FPL sync, raw responses
 * aren't snapshotted: entry/{id}/ contains the manager's real name.
 */
@Injectable()
export class ManagerSyncService {
  constructor(
    private readonly fpl: FplClient,
    private readonly prisma: PrismaService,
  ) {}

  async sync(fplEntryId: number): Promise<{ picks: number }> {
    const entry = fplManagerSchema.parse(await this.fpl.getEntry(fplEntryId));
    const squad =
      entry.current_event === null
        ? null
        : await this.fetchSquad(fplEntryId, entry.current_event);

    const history = fplHistorySchema.parse(
      await this.fpl.getHistory(fplEntryId),
    );

    const manager = {
      freeTransfers: freeTransfers(
        history.current.map((h) => ({
          event: h.event,
          transfers: h.event_transfers,
        })),
        history.chips,
      ),
      teamName: entry.name,
      totalPoints: entry.summary_overall_points ?? 0,
      overallRank: entry.summary_overall_rank,
      lastSyncedAt: new Date(),
      ...(squad && {
        bank: squad.data.entry_history.bank,
        value: squad.data.entry_history.value,
      }),
    };

    await this.prisma.$transaction(async (tx) => {
      const { id: managerId } = await tx.fplManager.upsert({
        where: { fplEntryId },
        update: manager,
        create: { fplEntryId, ...manager },
      });
      if (!squad) return;

      const { gameweekId, data } = squad;
      const summary = {
        points: data.entry_history.points,
        transfersCost: data.entry_history.event_transfers_cost,
        activeChip: data.active_chip,
        bank: data.entry_history.bank,
        value: data.entry_history.value,
      };
      await tx.managerGameweek.upsert({
        where: { managerId_gameweekId: { managerId, gameweekId } },
        update: summary,
        create: { managerId, gameweekId, ...summary },
      });

      // Replace the gameweek's picks, so running again adds no duplicates.
      const playerIds = await this.playerIds(data);
      await tx.managerPick.deleteMany({ where: { managerId, gameweekId } });
      await tx.managerPick.createMany({
        data: data.picks.map((pick) => ({
          managerId,
          gameweekId,
          playerId: playerIds.get(pick.element)!,
          position: pick.position,
          multiplier: pick.multiplier,
          isCaptain: pick.is_captain,
          isViceCaptain: pick.is_vice_captain,
        })),
      });
    });

    return { picks: squad?.data.picks.length ?? 0 };
  }

  /** The picks for a gameweek number of the latest season, or null if FPL has none. */
  private async fetchSquad(
    fplEntryId: number,
    number: number,
  ): Promise<{ gameweekId: number; data: FplPicks } | null> {
    const gameweek = await this.prisma.gameweek.findFirst({
      where: { number },
      orderBy: { season: 'desc' },
    });
    if (!gameweek) {
      throw new Error(`Gameweek ${number} isn't synced yet`);
    }

    try {
      const raw = await this.fpl.getPicks(fplEntryId, number);
      return { gameweekId: gameweek.id, data: fplPicksSchema.parse(raw) };
    } catch (error) {
      // A team created after that deadline has no picks for it.
      if (error instanceof FplHttpError && error.status === 404) return null;
      throw error;
    }
  }

  // FPL reuses player ids each season, so the most recently synced player wins.
  private async playerIds(data: FplPicks): Promise<Map<number, number>> {
    const elements = data.picks.map((pick) => pick.element);
    const players = await this.prisma.player.findMany({
      where: { fplId: { in: elements } },
      select: { id: true, fplId: true },
      orderBy: { updatedAt: 'asc' },
    });
    const ids = new Map(players.map((p) => [p.fplId, p.id]));
    const missing = elements.filter((element) => !ids.has(element));
    if (missing.length > 0) {
      throw new Error(`Players not synced yet: ${missing.join(', ')}`);
    }
    return ids;
  }
}
