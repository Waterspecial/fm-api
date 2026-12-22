import { z } from 'zod';
import { apiSchemas } from '../../common/openapi.js';

export const createGroupSchema = z
  .object({
    name: z
      .string({ error: 'is required' })
      .trim()
      .min(1, 'is required')
      .max(40, 'must be at most 40 characters'),
  })
  .register(apiSchemas, { id: 'CreateGroupRequest' });

export const joinGroupSchema = z
  .object({
    inviteCode: z
      .string({ error: 'is required' })
      .trim()
      .toUpperCase()
      .min(1, 'is required')
      .max(20),
  })
  .register(apiSchemas, { id: 'JoinGroupRequest' });

export const groupSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    // Only members ever see a group, so they can all invite.
    inviteCode: z.string(),
    memberCount: z.int(),
  })
  .register(apiSchemas, { id: 'Group' });

export const groupListSchema = z
  .object({ groups: z.array(groupSchema) })
  .register(apiSchemas, { id: 'GroupList' });

export const groupDetailSchema = groupSchema
  .extend({
    members: z.array(
      z.object({
        userId: z.uuid(),
        displayName: z.string(),
        role: z.enum(['owner', 'member']),
      }),
    ),
  })
  .register(apiSchemas, { id: 'GroupDetail' });

export type CreateGroupInput = z.infer<typeof createGroupSchema>;
export type JoinGroupInput = z.infer<typeof joinGroupSchema>;
export type Group = z.infer<typeof groupSchema>;
export type GroupList = z.infer<typeof groupListSchema>;
export type GroupDetail = z.infer<typeof groupDetailSchema>;
