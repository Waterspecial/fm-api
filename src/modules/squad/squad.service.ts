import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MODEL_VERSION } from '../../projections/expected-points.js';
import { nextFixtures } from './next-fixtures.js';
import type { SquadResponse } from './squad.schemas.js';

/** Reads the signed-in user's squad from our tables. Never calls FPL. */
@Injectable()
export class SquadService {
  constructor(private readonly prisma: PrismaService) {}

  async getSquad(userId: string): Promise<SquadResponse> {
    const link = await this.prisma.fplLink.findUnique({ where: { userId } });
    if (!link) {
      throw new NotFoundException('You have not chosen an FPL team');
    }

    const manager = await this.prisma.fplManager.findUnique({
      where: { fplEntryId: link.fplEntryId },
    });
    if (!manager) {
      return { squad: null }; // the first sync hasn't finished
    }

    const latest = await this.prisma.managerGameweek.findFirst({
      where: { managerId: manager.id },
      orderBy: [
        { gameweek: { season: 'desc' } },
        { gameweek: { number: 'desc' } },
      ],
      include: { gameweek: true },
    });

    return {
      squad: {
        teamName: manager.teamName,
        totalPoints: manager.totalPoints,
        overallRank: manager.overallRank,
        bank: manager.bank,
        value: manager.value,
        syncedAt: manager.lastSyncedAt.toISOString(),
        gameweek: latest && {
          number: latest.gameweek.number,
          points: latest.points,
          transfersCost: latest.transfersCost,
          activeChip: latest.activeChip,
        },
        picks: latest
          ? await this.picks(
              manager.id,
              latest.gameweekId,
              latest.gameweek.season,
            )
          : [],
      },
    };
  }

  private async picks(managerId: number, gameweekId: number, season: string) {
    const picks = await this.prisma.managerPick.findMany({
      where: { managerId, gameweekId },
      orderBy: { position: 'asc' },
      include: {
        player: {
          include: {
            team: true,
            stats: { where: { gameweekId } },
            projections: {
              where: {
                modelVersion: MODEL_VERSION,
                gameweek: { isNext: true, season },
              },
            },
          },
        },
      },
    });

    const teamIds = picks.map((p) => p.player.teamId);
    const fixtures = await this.prisma.fixture.findMany({
      where: {
        started: false,
        gameweek: { season },
        OR: [{ homeTeamId: { in: teamIds } }, { awayTeamId: { in: teamIds } }],
      },
      orderBy: [{ kickoff: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      include: { homeTeam: true, awayTeam: true, gameweek: true },
    });

    return picks.map((pick) => ({
      position: pick.position,
      playerId: pick.playerId,
      name: pick.player.webName,
      playerPosition: pick.player.position,
      club: pick.player.team.shortName,
      price: pick.player.price,
      status: pick.player.status,
      news: pick.player.news,
      isCaptain: pick.isCaptain,
      isViceCaptain: pick.isViceCaptain,
      multiplier: pick.multiplier,
      gameweekPoints: pick.player.stats[0]?.points ?? null,
      minutes: pick.player.stats[0]?.minutes ?? null,
      expectedPoints: pick.player.projections[0]?.expectedPoints ?? null,
      nextFixtures: nextFixtures(pick.player.teamId, fixtures),
    }));
  }
}
