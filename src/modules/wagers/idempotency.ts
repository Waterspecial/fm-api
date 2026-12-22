import { createHash } from 'node:crypto';
import { UnprocessableEntityException } from '@nestjs/common';
import type { Tx } from './ledger.service.js';

/**
 * Claims a key inside the caller's transaction. Returns the wager id if this
 * request already succeeded, or null to carry on. A second request with the
 * same key waits here until the first commits or rolls back.
 */
export async function claimKey(
  tx: Tx,
  userId: string,
  key: string,
  request: unknown,
): Promise<string | null> {
  const requestHash = createHash('sha256')
    .update(JSON.stringify(request))
    .digest('hex');

  const { count } = await tx.idempotencyKey.createMany({
    data: { userId, key, requestHash },
    skipDuplicates: true,
  });
  if (count === 1) return null;

  const saved = await tx.idempotencyKey.findUniqueOrThrow({
    where: { userId_key: { userId, key } },
  });
  if (saved.requestHash !== requestHash) {
    throw new UnprocessableEntityException(
      'This Idempotency-Key was used for a different request',
    );
  }
  return saved.wagerId!;
}

export async function finishKey(
  tx: Tx,
  userId: string,
  key: string,
  wagerId: string,
): Promise<void> {
  await tx.idempotencyKey.update({
    where: { userId_key: { userId, key } },
    data: { wagerId },
  });
}
