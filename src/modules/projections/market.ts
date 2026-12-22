import type { PrismaService } from '../../prisma/prisma.service.js';
import { MODEL_VERSION } from '../../projections/expected-points.js';
import type { MarketPlayer } from '../../projections/transfers.js';
import { HORIZON } from './projections.service.js';

/** Every player with their expected points over the next gameweeks. */
export async function loadMarket(
  prisma: PrismaService,
  next: { season: string; number: number },
): Promise<MarketPlayer[]> {
  const players = await prisma.player.findMany({
    include: {
      projections: {
        where: {
          modelVersion: MODEL_VERSION,
          gameweek: {
            season: next.season,
            number: { gte: next.number, lt: next.number + HORIZON },
          },
        },
      },
    },
  });
  return players.map((p) => ({
    playerId: p.id,
    name: p.webName,
    position: p.position,
    teamId: p.teamId,
    price: p.price,
    status: p.status,
    expectedPoints: p.projections.reduce((sum, x) => sum + x.expectedPoints, 0),
  }));
}
