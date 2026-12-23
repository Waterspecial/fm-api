import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MODEL_VERSION } from '../../projections/expected-points.js';
import { bestEleven } from '../../projections/team-rating.js';
import { HIT_COST, illegalSwap } from '../../projections/transfers.js';
import { nextFixtures } from '../squad/next-fixtures.js';
import { loadMarket } from './market.js';
import type {
  Comparison,
  PlayerList,
  PlayersQuery,
  SimulateInput,
  Simulation,
} from './players.schemas.js';
import { HORIZON } from './projections.service.js';

const round = (n: number) => Math.round(n * 100) / 100;

/** Player search, comparison and the transfer simulator. Reads only. */
@Injectable()
export class PlayersService {
  constructor(private readonly prisma: PrismaService) {}

  async search(query: PlayersQuery): Promise<PlayerList> {
    const players = await this.summaries({
      webName: query.search
        ? { contains: query.search, mode: 'insensitive' }
        : undefined,
      position: query.position,
      price: query.maxPrice ? { lte: query.maxPrice } : undefined,
    });
    players.sort(
      (a, b) => b.expectedPoints - a.expectedPoints || a.playerId - b.playerId,
    );
    return {
      total: players.length,
      players: players.slice(query.offset, query.offset + query.limit),
    };
  }

  async compare(ids: number[]): Promise<Comparison> {
    const players = await this.summaries({ id: { in: ids } });
    if (players.length !== ids.length) {
      throw new NotFoundException('One of those players does not exist');
    }
    const next = await this.nextGameweek();
    const fixtures = await this.prisma.fixture.findMany({
      where: { started: false, gameweek: { season: next?.season } },
      orderBy: [{ kickoff: { sort: 'asc', nulls: 'last' } }, { id: 'asc' }],
      include: { homeTeam: true, awayTeam: true, gameweek: true },
    });
    const teams = await this.prisma.player.findMany({
      where: { id: { in: ids } },
      select: { id: true, teamId: true },
    });
    const teamOf = new Map(teams.map((t) => [t.id, t.teamId]));

    return {
      players: ids.map((id) => ({
        ...players.find((p) => p.playerId === id)!,
        nextFixtures: nextFixtures(teamOf.get(id)!, fixtures),
      })),
    };
  }

  /** What one swap would do. Nothing is saved. */
  async simulate(userId: string, input: SimulateInput): Promise<Simulation> {
    const link = await this.prisma.fplLink.findUnique({ where: { userId } });
    if (!link) {
      throw new NotFoundException('You have not chosen an FPL team');
    }
    const manager = await this.prisma.fplManager.findUnique({
      where: { fplEntryId: link.fplEntryId },
    });
    const next = await this.nextGameweek();
    const latest =
      manager &&
      next &&
      (await this.prisma.managerGameweek.findFirst({
        where: { managerId: manager.id, gameweek: { season: next.season } },
        orderBy: { gameweek: { number: 'desc' } },
      }));
    if (!manager || !next || !latest) {
      throw new NotFoundException('Your squad is not ready yet');
    }

    const picks = await this.prisma.managerPick.findMany({
      where: { managerId: manager.id, gameweekId: latest.gameweekId },
    });
    const market = await loadMarket(this.prisma, next);
    const byId = new Map(market.map((p) => [p.playerId, p]));
    const squad = picks.map((p) => byId.get(p.playerId)!);
    const out = byId.get(input.outPlayerId);
    const incoming = byId.get(input.inPlayerId);
    if (!out || !incoming) {
      throw new NotFoundException('One of those players does not exist');
    }
    const bank = manager.bank ?? 0;
    const problem = illegalSwap(squad, out, incoming, bank);
    if (problem) {
      throw new BadRequestException(problem);
    }

    const points = (players: typeof squad) =>
      round(bestEleven(players).reduce((t, p) => t + p.expectedPoints, 0));
    const before = points(squad);
    const after = points(
      squad.map((p) => (p.playerId === out.playerId ? incoming : p)),
    );
    return {
      before,
      after,
      gain: round(after - before),
      bankAfter: bank + out.price - incoming.price,
      hitCost: manager.freeTransfers > 0 ? 0 : HIT_COST,
      pricesAreApproximate: true,
    };
  }

  private nextGameweek() {
    return this.prisma.gameweek.findFirst({
      where: { isNext: true },
      orderBy: { season: 'desc' },
    });
  }

  private async summaries(where: Prisma.PlayerWhereInput) {
    const next = await this.nextGameweek();
    const players = await this.prisma.player.findMany({
      where,
      include: {
        team: true,
        projections: {
          // With no next gameweek (season over) there's nothing to project.
          where: {
            modelVersion: MODEL_VERSION,
            gameweek: {
              season: next?.season ?? '',
              number: {
                gte: next?.number ?? 0,
                lt: (next?.number ?? 0) + HORIZON,
              },
            },
          },
          include: { gameweek: true },
          orderBy: { gameweek: { number: 'asc' } },
        },
      },
    });
    return players.map((p) => ({
      playerId: p.id,
      name: p.webName,
      position: p.position,
      club: p.team.shortName,
      price: p.price,
      status: p.status,
      news: p.news,
      totalPoints: p.totalPoints,
      pointsPerGame: p.pointsPerGame,
      form: p.form,
      minutes: p.minutes,
      expectedPoints: round(
        p.projections.reduce((t, x) => t + x.expectedPoints, 0),
      ),
      projections: p.projections.map((x) => ({
        gameweek: x.gameweek.number,
        expectedPoints: x.expectedPoints,
        low: x.low,
        high: x.high,
      })),
    }));
  }
}
