import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

export const linkFailureReasons = [
  'code_not_found',
  'entry_not_found',
  'code_expired',
  'already_linked',
  'fpl_unavailable',
] as const;

export type LinkFailureReason = (typeof linkFailureReasons)[number];

export const startLinkSchema = z
  .object({
    // The max is Postgres's largest integer.
    fplEntryId: z
      .int({ error: 'must be a whole number' })
      .positive('must be a positive number')
      .max(2_147_483_647, 'is too large'),
  })
  .register(apiSchemas, { id: 'StartFplLinkRequest' });

export const fplLinkSchema = z
  .object({
    fplEntryId: z.int(),
    status: z.enum(['pending', 'checking', 'verified', 'failed']),
    verifyCode: z.string().nullable(),
    codeExpiresAt: z.iso.datetime(),
    failureReason: z.enum(linkFailureReasons).nullable(),
    checkedAt: z.iso.datetime().nullable(),
    verifiedAt: z.iso.datetime().nullable(),
  })
  .register(apiSchemas, { id: 'FplLink' });

export type StartLinkInput = z.infer<typeof startLinkSchema>;
export type FplLinkResponse = z.infer<typeof fplLinkSchema>;
