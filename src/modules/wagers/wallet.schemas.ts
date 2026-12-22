import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const walletSchema = z
  .object({ balance: z.int() })
  .register(apiSchemas, { id: 'Wallet' });

export const ledgerPageSchema = z
  .object({
    total: z.int(),
    entries: z.array(
      z.object({
        amount: z.int(),
        reason: z.enum(['signup', 'topup', 'stake', 'refund', 'payout']),
        wagerId: z.uuid().nullable(),
        createdAt: z.iso.datetime(),
      }),
    ),
  })
  .register(apiSchemas, { id: 'LedgerPage' });

export type PageQuery = z.infer<typeof pageQuerySchema>;
export type Wallet = z.infer<typeof walletSchema>;
export type LedgerPage = z.infer<typeof ledgerPageSchema>;
