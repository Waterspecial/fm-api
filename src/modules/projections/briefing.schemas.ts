import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

export const ratingSchema = z
  .object({
    total: z.int(),
    startingXi: z.int(),
    bench: z.int(),
    captaincy: z.int(),
    fixtures: z.int(),
    explanation: z.string().nullable(),
  })
  .register(apiSchemas, { id: 'TeamRating' });

const captainChoice = z
  .object({
    playerId: z.int(),
    name: z.string(),
    expectedPoints: z.number(),
    low: z.number(),
    high: z.number(),
  })
  .register(apiSchemas, { id: 'CaptainChoice' });

export const captainSchema = z
  .object({
    captain: captainChoice,
    viceCaptain: captainChoice,
    explanation: z.string().nullable(),
  })
  .register(apiSchemas, { id: 'CaptainPick' });

const transferPlayer = z
  .object({
    playerId: z.int(),
    name: z.string(),
    price: z.int(),
    expectedPoints: z.number(),
  })
  .register(apiSchemas, { id: 'TransferPlayer' });

export const transfersSchema = z
  .object({
    freeTransfers: z.int(),
    // FPL doesn't publish selling prices, so budgets use current prices.
    pricesAreApproximate: z.boolean(),
    suggestions: z.array(
      z.object({
        out: transferPlayer,
        in: transferPlayer,
        gain: z.number(),
        hitCost: z.int(),
        worthIt: z.boolean(),
      }),
    ),
    explanation: z.string().nullable(),
  })
  .register(apiSchemas, { id: 'TransferSuggestions' });

export const briefingSchema = z
  .object({
    gameweek: z.int(),
    deadline: z.iso.datetime(),
    // Each is null until the worker has calculated it.
    rating: ratingSchema.nullable(),
    captain: captainSchema.nullable(),
    transfers: transfersSchema.nullable(),
  })
  .register(apiSchemas, { id: 'Briefing' });

export const briefingQuerySchema = z.object({
  gw: z.coerce.number().int().min(1).max(38).optional(),
});

export type Briefing = z.infer<typeof briefingSchema>;
