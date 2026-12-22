import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FplClient } from './fpl.client.js';
import { fplLiveSchema } from './fpl.schemas.js';

// A match and its stoppages are over within this long of kick-off.
export const MATCH_WINDOW_MS = 3 * 60 * 60 * 1000;

/** Player points during matches, and once more when the gameweek is final. */
@Injectable()
export class LiveSyncService {
  private readonly logger = new Logger(LiveSyncService.name);

  constructor(
    private readonly fpl: FplClient,
    private readonly prisma: PrismaService,
  ) {}

  /** Calls FPL only for gameweeks with a match on, or final scores still to store. */
  async sync(now = new Date()): Promise<{ gameweeks: number[] }> {
    const gameweeks = await this.prisma.gameweek.findMany({
      where: {
        OR: [
          {
            fixtures: {
              some: {
                kickoff: {
                  gt: new Date(now.getTime() - MATCH_WINDOW_MS),
                  lte: now,
                },
              },
            },
          },
          { dataChecked: true, liveFinalAt: null },
        ],
      },
      orderBy: [{ season: 'asc' }, { number: 'asc' }],
    });

    for (const gameweek of gameweeks) {
      await this.syncGameweek(gameweek.id, gameweek.number);
      if (gameweek.dataChecked) {
        await this.prisma.gameweek.update({
          where: { id: gameweek.id },
          data: { liveFinalAt: now },
        });
      }
    }
    return { gameweeks: gameweeks.map((g) => g.number) };
  }

  private async syncGameweek(gameweekId: number, number: number) {
    const raw = await this.fpl.getLive(number);

    // Saved before validating. One row per gameweek, or it would grow every 5 minutes.
    await this.prisma.$transaction([
      this.prisma.gameweekSnapshot.deleteMany({
        where: { source: 'LIVE', gameweekId },
      }),
      this.prisma.gameweekSnapshot.create({
        data: {
          source: 'LIVE',
          gameweekId,
          payload: raw as Prisma.InputJsonValue,
        },
      }),
    ]);

    const { elements } = fplLiveSchema.parse(raw);
    const players = await this.prisma.player.findMany({
      select: { id: true, fplId: true },
      orderBy: { updatedAt: 'asc' },
    });
    const ids = new Map(players.map((p) => [p.fplId, p.id]));

    const rows = elements.flatMap(({ id, stats }) => {
      const playerId = ids.get(id);
      if (playerId === undefined) return []; // added since the last sync
      return {
        playerId,
        gameweekId,
        points: stats.total_points,
        minutes: stats.minutes,
        bonus: stats.bonus,
        goals: stats.goals_scored,
        assists: stats.assists,
        cleanSheets: stats.clean_sheets,
      };
    });
    await this.prisma.$transaction([
      this.prisma.playerGameweekStat.deleteMany({ where: { gameweekId } }),
      this.prisma.playerGameweekStat.createMany({ data: rows }),
    ]);
    this.logger.log(`Live points for GW${number}: ${rows.length} players`);
  }
}
