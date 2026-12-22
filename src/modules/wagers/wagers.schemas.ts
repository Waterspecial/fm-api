import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';
import { pageQuerySchema } from './wallet.schemas.js';

const statuses = [
  'open',
  'matched',
  'live',
  'settled',
  'cancelled',
  'expired',
] as const;

export const createWagerSchema = z
  .object({
    visibility: z.enum(['private', 'public']),
    stake: z.int().positive().max(1_000_000),
    groupId: z.uuid().optional(),
    invitedUserId: z.uuid().optional(),
  })
  .refine((w) => (w.visibility === 'private') === Boolean(w.groupId), {
    message: 'is required for private wagers, and only for them',
    path: ['groupId'],
  })
  .refine((w) => !w.invitedUserId || w.visibility === 'private', {
    message: 'only private wagers can name an opponent',
    path: ['invitedUserId'],
  })
  .register(apiSchemas, { id: 'CreateWagerRequest' });

export const myWagersQuerySchema = pageQuerySchema.extend({
  status: z.enum(statuses).optional(),
});

export const publicWagersQuerySchema = pageQuerySchema.extend({
  gw: z.coerce.number().int().min(1).max(38).optional(),
});

const player = z.object({ displayName: z.string() });

export const wagerSchema = z
  .object({
    id: z.uuid(),
    visibility: z.enum(['private', 'public']),
    groupId: z.uuid().nullable(),
    gameweek: z.int(),
    stake: z.int(),
    status: z.enum(statuses),
    expiresAt: z.iso.datetime(),
    creator: player,
    opponent: player.nullable(),
    invited: player.nullable(),
    // How this wager relates to the signed-in user.
    mine: z.enum(['creator', 'opponent']).nullable(),
  })
  .register(apiSchemas, { id: 'Wager' });

export const wagerPageSchema = z
  .object({ total: z.int(), wagers: z.array(wagerSchema) })
  .register(apiSchemas, { id: 'WagerPage' });

export type CreateWagerInput = z.infer<typeof createWagerSchema>;
export type MyWagersQuery = z.infer<typeof myWagersQuerySchema>;
export type PublicWagersQuery = z.infer<typeof publicWagersQuerySchema>;
export type Wager = z.infer<typeof wagerSchema>;
export type WagerPage = z.infer<typeof wagerPageSchema>;
