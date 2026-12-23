import { z } from 'zod';

export const startSchema = z.object({ assetId: z.uuid('Choose a machine'), projectId: z.uuid('Choose a project') });

export const conditionSchema = z.object({
  condition: z.enum(['good', 'worn', 'damaged'], { message: 'Choose the condition' }),
  note: z.string().trim().max(500, 'Use 500 characters or fewer').nullable().optional().transform((v) => v || null),
}).refine((v) => v.condition !== 'damaged' || v.note, { path: ['note'], message: 'Describe the damage' });
