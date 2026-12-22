import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MODEL_VERSION } from '../../projections/expected-points.js';
import {
  pickCaptain,
  rateTeam,
  type SquadPlayer,
} from '../../projections/team-rating.js';
import { suggestTransfers } from '../../projections/transfers.js';
import { Explainer } from './explainer.js';
import type { ExplanationType as Type } from './explanation-templates.js';
import { loadMarket } from './market.js';

/** Works out each user's recommendations for the next gameweek. Run by the worker. */
@Injectable()
export class RecommendationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly explainer: Explainer,
  ) {}

  async recalculateForEntry(fplEntryId: number): Promise<{ users: number }> {
    const links = await this.prisma.fplLink.findMany({
      where: { fplEntryId, status: 'verified' },
    });
    const next = await this.prisma.gameweek.findFirst({
      where: { isNext: true },
      orderBy: { season: 'desc' },
    });
    if (links.length === 0 || !next) return { users: 0 };

    const squad = await this.squad(fplEntryId, next);
    if (!squad) return { users: 0 }; // no picks or projections yet

    const captainPick = pickCaptain(squad.players);
    const choice = ({
      playerId,
      name,
      expectedPoints,
      low,
      high,
    }: SquadPlayer) => ({
      playerId,
      name,
      expectedPoints,
      low,
      high,
    });
    const market = await loadMarket(this.prisma, next);
    const byId = new Map(market.map((p) => [p.playerId, p]));
    const owned = squad.players.map((p) => byId.get(p.playerId)!);
    const { bank, freeTransfers } = squad.manager;
    const brief = (p: (typeof market)[number]) => ({
      playerId: p.playerId,
      name: p.name,
      price: p.price,
      expectedPoints: Math.round(p.expectedPoints * 100) / 100,
    });

    const payloads: Record<Type, object> = {
      transfers: {
        freeTransfers,
        pricesAreApproximate: true,
        suggestions: suggestTransfers(
          owned,
          market,
          bank ?? 0,
          freeTransfers,
        ).map((s) => ({ ...s, out: brief(s.out), in: brief(s.in) })),
      },
      rating: rateTeam(squad.players, squad.captainId),
      captain: {
        captain: choice(captainPick.captain),
        viceCaptain: choice(captainPick.viceCaptain),
      },
    };

    for (const { userId } of links) {
      for (const [type, payload] of Object.entries(payloads)) {
        await this.save(userId, next.id, type as Type, payload);
      }
    }
    return { users: links.length };
  }

  private async save(
    userId: string,
    gameweekId: number,
    type: Type,
    payload: object,
  ): Promise<void> {
    const key = { userId_gameweekId_type: { userId, gameweekId, type } };
    const hash = createHash('sha256')
      .update(JSON.stringify([this.explainer.model, payload]))
      .digest('hex');
    const existing = await this.prisma.recommendation.findUnique({
      where: key,
    });
    // Same inputs, same explanation: don't pay for it twice.
    if (existing?.inputHash === hash) return;

    const { text, final } = await this.explainer.explain(type, payload);
    const data = {
      payload: payload as Prisma.InputJsonValue,
      explanation: text,
      inputHash: final ? hash : null,
    };
    await this.prisma.recommendation.upsert({
      where: key,
      update: data,
      create: { userId, gameweekId, type, ...data },
    });
  }

  /** The last picks, with each player's projection for gameweek `next`. */
  private async squad(
    fplEntryId: number,
    next: { id: number; season: string },
  ) {
    const manager = await this.prisma.fplManager.findUnique({
      where: { fplEntryId },
    });
    if (!manager) return null;

    const latest = await this.prisma.managerGameweek.findFirst({
      where: { managerId: manager.id, gameweek: { season: next.season } },
      orderBy: { gameweek: { number: 'desc' } },
    });
    if (!latest) return null;

    const picks = await this.prisma.managerPick.findMany({
      where: { managerId: manager.id, gameweekId: latest.gameweekId },
      include: {
        player: {
          include: {
            projections: {
              where: { gameweekId: next.id, modelVersion: MODEL_VERSION },
            },
          },
        },
      },
    });
    if (picks.some((p) => p.player.projections.length === 0)) return null;

    const fixtures = await this.prisma.fixture.findMany({
      where: { gameweekId: next.id },
    });
    const difficulties = (teamId: number) =>
      fixtures.flatMap((f) => {
        if (f.homeTeamId === teamId) return [f.homeDifficulty];
        if (f.awayTeamId === teamId) return [f.awayDifficulty];
        return [];
      });

    const players: SquadPlayer[] = picks.map((pick) => {
      const { expectedPoints, low, high } = pick.player.projections[0];
      return {
        playerId: pick.playerId,
        name: pick.player.webName,
        position: pick.player.position,
        slot: pick.position,
        expectedPoints,
        low,
        high,
        difficulties: difficulties(pick.player.teamId),
      };
    });
    return {
      players,
      captainId: picks.find((p) => p.isCaptain)?.playerId,
      manager,
    };
  }
}
