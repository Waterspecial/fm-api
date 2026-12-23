import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

const fixture = z
  .object({
    gameweek: z.int(),
    opponent: z.string(),
    home: z.boolean(),
    difficulty: z.int(),
    kickoff: z.iso.datetime().nullable(),
  })
  .register(apiSchemas, { id: 'SquadFixture' });

const pick = z
  .object({
    position: z.int(),
    playerId: z.int(),
    name: z.string(),
    playerPosition: z.enum(['GKP', 'DEF', 'MID', 'FWD']),
    club: z.string(),
    price: z.int(),
    status: z.string(),
    news: z.string(),
    isCaptain: z.boolean(),
    isViceCaptain: z.boolean(),
    multiplier: z.int(),
    // Null until the gameweek's matches have been synced.
    gameweekPoints: z.int().nullable(),
    minutes: z.int().nullable(),
    // For the next gameweek; null until calculated.
    expectedPoints: z.number().nullable(),
    nextFixtures: z.array(fixture),
  })
  .register(apiSchemas, { id: 'SquadPick' });

const squad = z
  .object({
    teamName: z.string(),
    totalPoints: z.int(),
    overallRank: z.int().nullable(),
    bank: z.int().nullable(),
    value: z.int().nullable(),
    syncedAt: z.iso.datetime(),
    gameweek: z
      .object({
        number: z.int(),
        points: z.int(),
        transfersCost: z.int(),
        activeChip: z.string().nullable(),
      })
      .nullable(),
    picks: z.array(pick),
  })
  .register(apiSchemas, { id: 'Squad' });

export const squadResponseSchema = z
  .object({ squad: squad.nullable() })
  .register(apiSchemas, { id: 'SquadResponse' });

export type SquadResponse = z.infer<typeof squadResponseSchema>;
