import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GroupsService } from '../social/groups.service.js';
import type { Leaderboard, LeaderboardQuery } from './leaderboard.schemas.js';

/** Ranks by balance plus stakes held in unfinished wagers. */
@Injectable()
export class LeaderboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly groups: GroupsService,
  ) {}

  async get(
    userId: string,
    { groupId, limit, offset }: LeaderboardQuery,
  ): Promise<Leaderboard> {
    if (groupId) {
      await this.groups.requireMember(groupId, userId);
    }
    const group = groupId ?? null;

    const rows = await this.prisma.$queryRaw<
      { userId: string; displayName: string; credits: number; total: number }[]
    >`
      WITH balances AS (
        SELECT user_id, SUM(amount) AS amount
        FROM ledger_entries GROUP BY user_id
      ), held AS (
        SELECT p.user_id, SUM(w.stake) AS amount
        FROM wager_participants p
        JOIN wagers w ON w.id = p.wager_id
        WHERE w.status IN ('open', 'matched', 'live')
        GROUP BY p.user_id
      )
      SELECT u.id AS "userId", u.display_name AS "displayName",
        (b.amount + COALESCE(h.amount, 0))::int AS credits,
        (COUNT(*) OVER ())::int AS total
      FROM balances b
      JOIN users u ON u.id = b.user_id
      LEFT JOIN held h ON h.user_id = b.user_id
      WHERE ${group}::uuid IS NULL OR EXISTS (
        SELECT 1 FROM group_members m
        WHERE m.group_id = ${group}::uuid AND m.user_id = u.id
      )
      ORDER BY credits DESC, u.display_name, u.id
      LIMIT ${limit} OFFSET ${offset}
    `;

    return {
      total: rows[0]?.total ?? 0,
      entries: rows.map((row, i) => ({
        rank: offset + i + 1,
        displayName: row.displayName,
        credits: row.credits,
        isMe: row.userId === userId,
      })),
    };
  }
}
