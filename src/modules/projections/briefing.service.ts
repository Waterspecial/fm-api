import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Briefing } from './briefing.schemas.js';

/** Serves what the worker calculated. */
@Injectable()
export class BriefingService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string, gw?: number): Promise<Briefing> {
    const link = await this.prisma.fplLink.findUnique({ where: { userId } });
    if (!link) {
      throw new NotFoundException('You have not chosen an FPL team');
    }
    const gameweek = await this.prisma.gameweek.findFirst({
      where: gw === undefined ? { isNext: true } : { number: gw },
      orderBy: { season: 'desc' },
    });
    if (!gameweek) {
      throw new NotFoundException('No such gameweek');
    }

    const rows = await this.prisma.recommendation.findMany({
      where: { userId, gameweekId: gameweek.id },
    });
    const find = <T>(type: string): T | null => {
      const row = rows.find((r) => r.type === type);
      return row
        ? ({ ...(row.payload as object), explanation: row.explanation } as T)
        : null;
    };

    return {
      gameweek: gameweek.number,
      deadline: gameweek.deadline.toISOString(),
      rating: find('rating'),
      captain: find('captain'),
      transfers: find('transfers'),
    };
  }
}
