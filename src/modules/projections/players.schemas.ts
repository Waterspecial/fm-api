import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

const id = z.coerce.number().int().positive().max(2_147_483_647);

export const playersQuerySchema = z.object({
  /** Part of the player's name. */
  search: z.string().trim().max(40).optional(),
  position: z.enum(['GKP', 'DEF', 'MID', 'FWD']).optional(),
  /** In tenths: 75 means £7.5m. */
  maxPrice: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const compareQuerySchema = z.object({
  ids: z
    .string({ error: 'is required' })
    .transform((value): unknown[] => [...new Set(value.split(','))])
    .pipe(z.array(id).min(2, 'give 2 to 4 ids').max(4, 'give 2 to 4 ids')),
});

export const simulateSchema = z
  .object({
    outPlayerId: z.int().positive().max(2_147_483_647),
    inPlayerId: z.int().positive().max(2_147_483_647),
  })
  .register(apiSchemas, { id: 'SimulateTransferRequest' });

const gameweekProjection = z.object({
  gameweek: z.int(),
  expectedPoints: z.number(),
  low: z.number(),
  high: z.number(),
});

const playerSummary = z
  .object({
    playerId: z.int(),
    name: z.string(),
    position: z.enum(['GKP', 'DEF', 'MID', 'FWD']),
    club: z.string(),
    price: z.int(),
    status: z.string(),
    news: z.string(),
    totalPoints: z.int(),
    pointsPerGame: z.number(),
    form: z.number(),
    minutes: z.int(),
    // Over the next gameweeks.
    expectedPoints: z.number(),
    projections: z.array(gameweekProjection),
  })
  .register(apiSchemas, { id: 'PlayerSummary' });

export const playerListSchema = z
  .object({ total: z.int(), players: z.array(playerSummary) })
  .register(apiSchemas, { id: 'PlayerList' });

const comparedFixture = z.object({
  gameweek: z.int(),
  opponent: z.string(),
  home: z.boolean(),
  difficulty: z.int(),
  kickoff: z.iso.datetime().nullable(),
});

export const comparisonSchema = z
  .object({
    players: z.array(
      playerSummary.extend({ nextFixtures: z.array(comparedFixture) }),
    ),
  })
  .register(apiSchemas, { id: 'PlayerComparison' });

export const simulationSchema = z
  .object({
    // Best eleven's expected points over the next gameweeks.
    before: z.number(),
    after: z.number(),
    gain: z.number(),
    bankAfter: z.int(),
    hitCost: z.int(),
    pricesAreApproximate: z.boolean(),
  })
  .register(apiSchemas, { id: 'TransferSimulation' });

export type PlayersQuery = z.infer<typeof playersQuerySchema>;
export type SimulateInput = z.infer<typeof simulateSchema>;
export type PlayerList = z.infer<typeof playerListSchema>;
export type Comparison = z.infer<typeof comparisonSchema>;
export type Simulation = z.infer<typeof simulationSchema>;
