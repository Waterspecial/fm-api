import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  MODEL_VERSION,
  projectGameweek,
} from '../../projections/expected-points.js';

/** How many gameweeks ahead are projected. */
export const HORIZON = 3;

/** Recalculates every player's projections from our tables. Run by the worker. */
@Injectable()
export class ProjectionsService {
  private readonly logger = new Logger(ProjectionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async recalculate(): Promise<{ players: number; gameweeks: number }> {
    const next = await this.prisma.gameweek.findFirst({
      where: { isNext: true },
      orderBy: { season: 'desc' },
    });
    if (!next) return { players: 0, gameweeks: 0 }; // season over

    const gameweeks = await this.prisma.gameweek.findMany({
      where: {
        season: next.season,
        number: { gte: next.number, lt: next.number + HORIZON },
      },
    });
    const fixtures = await this.prisma.fixture.findMany({
      where: { gameweek: { season: next.season } },
    });
    const players = await this.prisma.player.findMany();

    // Per club: matches finished, and difficulties per gameweek.
    const played = new Map<number, number>();
    const difficulties = new Map<string, number[]>();
    for (const f of fixtures) {
      for (const [teamId, difficulty] of [
        [f.homeTeamId, f.homeDifficulty],
        [f.awayTeamId, f.awayDifficulty],
      ]) {
        if (f.finished) played.set(teamId, (played.get(teamId) ?? 0) + 1);
        const key = `${teamId}:${f.gameweekId}`;
        difficulties.set(key, [...(difficulties.get(key) ?? []), difficulty]);
      }
    }

    const rows = gameweeks.flatMap((gameweek) =>
      players.map((player) => ({
        playerId: player.id,
        gameweekId: gameweek.id,
        modelVersion: MODEL_VERSION,
        ...projectGameweek(
          {
            ...player,
            chanceOfPlaying: player.chanceOfPlayingNextRound,
            teamGames: played.get(player.teamId) ?? 0,
          },
          difficulties.get(`${player.teamId}:${gameweek.id}`) ?? [],
        ),
      })),
    );

    await this.prisma.$transaction([
      this.prisma.projection.deleteMany({
        where: {
          modelVersion: MODEL_VERSION,
          gameweekId: { in: gameweeks.map((g) => g.id) },
        },
      }),
      this.prisma.projection.createMany({ data: rows }),
    ]);
    this.logger.log(
      `Projections: ${players.length} players, ${gameweeks.length} gameweeks`,
    );
    return { players: players.length, gameweeks: gameweeks.length };
  }
}
