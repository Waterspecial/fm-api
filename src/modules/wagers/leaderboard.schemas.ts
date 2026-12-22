import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';
import { pageQuerySchema } from './wallet.schemas.js';

export const leaderboardQuerySchema = pageQuerySchema.extend({
  groupId: z.uuid().optional(),
});

export const leaderboardSchema = z
  .object({
    total: z.int(),
    entries: z.array(
      z.object({
        rank: z.int(),
        displayName: z.string(),
        credits: z.int(),
        isMe: z.boolean(),
      }),
    ),
  })
  .register(apiSchemas, { id: 'Leaderboard' });

export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;
export type Leaderboard = z.infer<typeof leaderboardSchema>;
