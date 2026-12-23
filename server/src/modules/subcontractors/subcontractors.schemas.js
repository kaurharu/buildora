import { z } from 'zod';
import { REQUIREMENTS } from './documents.service.js';

const optional = (max) =>
  z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);

export const addSchema = z.object({ contractorId: z.uuid('Choose a contractor from the list') });
export const requirementsSchema = z.object({
  required: z.array(z.enum(Object.keys(REQUIREMENTS), { message: 'Choose documents from the list' })).max(10).transform((v) => [...new Set(v)]),
});
export const notesSchema = z.object({ notes: optional(2000) });
export const expireSchema = z.object({ reason: optional(500) });
