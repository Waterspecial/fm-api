import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Group, GroupDetail, GroupList } from './groups.schemas.js';
import { generateInviteCode } from './invite-code.js';

const withCount = { _count: { select: { members: true } } } as const;

type Row = {
  id: string;
  name: string;
  inviteCode: string;
  _count: { members: number };
};

const toGroup = (row: Row): Group => ({
  id: row.id,
  name: row.name,
  inviteCode: row.inviteCode,
  memberCount: row._count.members,
});

@Injectable()
export class GroupsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The one membership check. 404, so outsiders can't tell a group exists. */
  async requireMember(groupId: string, userId: string): Promise<void> {
    const member = await this.prisma.groupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
    });
    if (!member) {
      throw new NotFoundException('No such group');
    }
  }

  async create(userId: string, name: string): Promise<Group> {
    const group = await this.prisma.group.create({
      data: {
        name,
        ownerId: userId,
        inviteCode: generateInviteCode(),
        members: { create: { userId, role: 'owner' } },
      },
      include: withCount,
    });
    return toGroup(group);
  }

  async join(userId: string, inviteCode: string): Promise<Group> {
    const group = await this.prisma.group.findUnique({
      where: { inviteCode },
    });
    if (!group) {
      throw new NotFoundException('No group has that invite code');
    }
    // Joining twice does nothing.
    await this.prisma.groupMember.createMany({
      data: { groupId: group.id, userId, role: 'member' },
      skipDuplicates: true,
    });
    return toGroup(
      await this.prisma.group.findUniqueOrThrow({
        where: { id: group.id },
        include: withCount,
      }),
    );
  }

  async list(userId: string): Promise<GroupList> {
    const groups = await this.prisma.group.findMany({
      where: { members: { some: { userId } } },
      include: withCount,
      orderBy: { createdAt: 'asc' },
    });
    return { groups: groups.map(toGroup) };
  }

  async get(userId: string, groupId: string): Promise<GroupDetail> {
    await this.requireMember(groupId, userId);
    const group = await this.prisma.group.findUniqueOrThrow({
      where: { id: groupId },
      include: {
        ...withCount,
        members: {
          include: { user: { select: { displayName: true } } },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });
    return {
      ...toGroup(group),
      members: group.members.map((m) => ({
        userId: m.userId,
        displayName: m.user.displayName,
        role: m.role as 'owner' | 'member',
      })),
    };
  }
}
