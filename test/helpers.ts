import type { PrismaService } from '../src/prisma/prisma.service.js';

/** Removes test users and their credits. The only place the ledger is deleted. */
export async function deleteUsers(prisma: PrismaService, emails: string[]) {
  const users = await prisma.user.findMany({
    where: { email: { in: emails } },
    select: { id: true },
  });
  const ids = users.map((u) => u.id);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL fm.ledger_cleanup = 'on'`;
    // Cascades to participants and settlements.
    await tx.wager.deleteMany({ where: { creatorId: { in: ids } } });
    await tx.group.deleteMany({ where: { ownerId: { in: ids } } });
    await tx.ledgerEntry.deleteMany({ where: { userId: { in: ids } } });
    await tx.user.deleteMany({ where: { id: { in: ids } } });
  });
}
