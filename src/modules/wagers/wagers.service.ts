import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GroupsService } from '../social/groups.service.js';
import { claimKey, finishKey } from './idempotency.js';
import { LedgerService, type Tx } from './ledger.service.js';
import { stakeProblem, type Visibility } from './wager.rules.js';
import type {
  CreateWagerInput,
  MyWagersQuery,
  PublicWagersQuery,
  Wager,
  WagerPage,
} from './wagers.schemas.js';

const include = {
  gameweek: true,
  creator: { select: { displayName: true } },
  invitedUser: { select: { displayName: true } },
  participants: { include: { user: { select: { displayName: true } } } },
} satisfies Prisma.WagerInclude;

type Row = Prisma.WagerGetPayload<{ include: typeof include }>;

function toWager(row: Row, userId: string): Wager {
  const opponent = row.participants.find((p) => p.side === 'opponent');
  const mine = row.participants.find((p) => p.userId === userId);
  return {
    id: row.id,
    visibility: row.visibility,
    groupId: row.groupId,
    gameweek: row.gameweek.number,
    stake: row.stake,
    status: row.status,
    expiresAt: row.expiresAt.toISOString(),
    creator: { displayName: row.creator.displayName },
    opponent: opponent ? { displayName: opponent.user.displayName } : null,
    invited: row.invitedUser,
    mine: (mine?.side as Wager['mine']) ?? null,
  };
}

/** The API's wager actions. Each one that moves credits is one transaction. */
@Injectable()
export class WagersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly groups: GroupsService,
  ) {}

  async create(
    userId: string,
    key: string,
    input: CreateWagerInput,
  ): Promise<Wager> {
    const id = await this.prisma.$transaction(async (tx) => {
      const done = await claimKey(tx, userId, key, ['create', input]);
      if (done) return done;

      const fplEntryId = await this.verifiedEntry(tx, userId);
      if (input.groupId) {
        await this.groups.requireMember(input.groupId, userId);
      }
      if (input.invitedUserId) {
        if (input.invitedUserId === userId) {
          throw new BadRequestException("You can't wager against yourself");
        }
        await this.groups.requireMember(input.groupId!, input.invitedUserId);
      }

      // The next gameweek whose deadline hasn't passed.
      const gameweek = await tx.gameweek.findFirst({
        where: { deadline: { gt: new Date() } },
        orderBy: { deadline: 'asc' },
      });
      if (!gameweek) {
        throw new ConflictException('There is no gameweek to wager on');
      }

      const wager = await tx.wager.create({
        data: {
          creatorId: userId,
          visibility: input.visibility,
          groupId: input.groupId,
          invitedUserId: input.invitedUserId,
          gameweekId: gameweek.id,
          stake: input.stake,
          expiresAt: gameweek.deadline,
          participants: {
            create: { userId, side: 'creator', fplEntryId },
          },
        },
      });
      await this.stake(tx, userId, wager.id, input.stake, input.visibility);
      await finishKey(tx, userId, key, wager.id);
      return wager.id;
    });
    return this.read(id, userId);
  }

  /** An opponent matches the stake. */
  async accept(userId: string, key: string, wagerId: string): Promise<Wager> {
    await this.prisma.$transaction(async (tx) => {
      if (await claimKey(tx, userId, key, ['accept', wagerId])) return;

      // Lock order everywhere: the wager, then the user.
      const wager = await this.lockWager(tx, wagerId);
      if (!wager || !(await this.canSee(tx, wager, userId))) {
        throw new NotFoundException('No such wager');
      }
      if (wager.creatorId === userId) {
        throw new ConflictException("You can't accept your own wager");
      }
      const now = new Date();
      if (
        wager.status !== 'open' ||
        wager.expiresAt <= now ||
        wager.gameweek.deadline <= now
      ) {
        throw new ConflictException('This wager is no longer open');
      }
      const fplEntryId = await this.verifiedEntry(tx, userId);
      if (wager.participants.some((p) => p.fplEntryId === fplEntryId)) {
        throw new ConflictException('Both sides have the same FPL ID');
      }

      await tx.wagerParticipant.create({
        data: { wagerId, userId, side: 'opponent', fplEntryId },
      });
      await tx.wager.update({
        where: { id: wagerId },
        data: { status: 'matched' },
      });
      await this.stake(tx, userId, wagerId, wager.stake, wager.visibility);
      await finishKey(tx, userId, key, wagerId);
    });
    return this.read(wagerId, userId);
  }

  /** Only the creator, only while open. Refunds the stake. */
  async cancel(userId: string, wagerId: string): Promise<Wager> {
    await this.prisma.$transaction(async (tx) => {
      // Locked, so a cancel and an accept can't both succeed.
      const wager = await this.lockWager(tx, wagerId);
      if (!wager) throw new NotFoundException('No such wager');
      if (wager.creatorId !== userId) {
        throw new ForbiddenException('Only its creator can cancel a wager');
      }
      if (wager.status !== 'open') {
        throw new ConflictException('Only an open wager can be cancelled');
      }
      await tx.wager.update({
        where: { id: wagerId },
        data: { status: 'cancelled' },
      });
      await this.ledger.record(tx, {
        userId,
        amount: wager.stake,
        reason: 'refund',
        wagerId,
        dedupeKey: `refund:${wagerId}:${userId}`,
      });
    });
    return this.read(wagerId, userId);
  }

  /** The open public board, for verified users. */
  async publicBoard(
    userId: string,
    query: PublicWagersQuery,
  ): Promise<WagerPage> {
    await this.verifiedEntry(this.prisma, userId);
    return this.page(userId, query, {
      visibility: 'public',
      status: 'open',
      expiresAt: { gt: new Date() },
      gameweek: query.gw ? { number: query.gw } : undefined,
    });
  }

  async mine(userId: string, query: MyWagersQuery): Promise<WagerPage> {
    return this.page(userId, query, {
      status: query.status,
      OR: [{ participants: { some: { userId } } }, { invitedUserId: userId }],
    });
  }

  /** Open wagers in a group that this member could accept or has created. */
  async forGroup(
    userId: string,
    groupId: string,
    query: MyWagersQuery,
  ): Promise<WagerPage> {
    await this.groups.requireMember(groupId, userId);
    return this.page(userId, query, { groupId, status: query.status });
  }

  private async page(
    userId: string,
    { limit, offset }: { limit: number; offset: number },
    where: Prisma.WagerWhereInput,
  ): Promise<WagerPage> {
    const [total, rows] = await Promise.all([
      this.prisma.wager.count({ where }),
      this.prisma.wager.findMany({
        where,
        include,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
      }),
    ]);
    return { total, wagers: rows.map((row) => toWager(row, userId)) };
  }

  private async read(id: string, userId: string): Promise<Wager> {
    const row = await this.prisma.wager.findUniqueOrThrow({
      where: { id },
      include,
    });
    return toWager(row, userId);
  }

  private async lockWager(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM wagers WHERE id = ${id}::uuid FOR UPDATE`;
    return tx.wager.findUnique({
      where: { id },
      include: { participants: true, gameweek: true },
    });
  }

  // Private wagers are for group members, or only the one invited.
  private async canSee(
    tx: Tx,
    wager: {
      visibility: Visibility;
      groupId: string | null;
      invitedUserId: string | null;
    },
    userId: string,
  ): Promise<boolean> {
    if (wager.visibility === 'public') return true;
    if (wager.invitedUserId && wager.invitedUserId !== userId) return false;
    const member = await tx.groupMember.findUnique({
      where: { groupId_userId: { groupId: wager.groupId!, userId } },
    });
    return member !== null;
  }

  private async verifiedEntry(db: Tx, userId: string): Promise<number> {
    const link = await db.fplLink.findUnique({ where: { userId } });
    if (link?.status !== 'verified') {
      throw new ForbiddenException('Verify your FPL ID to use wagers');
    }
    return link.fplEntryId;
  }

  /** Locks the user, checks the limit against their balance, then deducts. */
  private async stake(
    tx: Tx,
    userId: string,
    wagerId: string,
    amount: number,
    visibility: Visibility,
  ): Promise<void> {
    await this.ledger.lockUser(tx, userId);
    await this.ledger.ensureGrant(userId, tx);
    const balance = await this.ledger.balance(userId, tx);
    const problem = stakeProblem(amount, balance, visibility);
    if (problem) {
      throw new BadRequestException(problem);
    }
    await this.ledger.record(tx, {
      userId,
      amount: -amount,
      reason: 'stake',
      wagerId,
      dedupeKey: `stake:${wagerId}:${userId}`,
    });
  }
}
