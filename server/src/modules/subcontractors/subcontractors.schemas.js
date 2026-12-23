import { z } from 'zod';

const optional = (max) =>
  z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);

export const addSchema = z.object({ contractorId: z.uuid('Choose a contractor from the list') });
export const notesSchema = z.object({ notes: optional(2000) });
export const expireSchema = z.object({ reason: optional(500) });
