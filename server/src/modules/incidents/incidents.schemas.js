import { z } from 'zod';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const optional = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullish().transform((v) => v || null);
const text = (message, min, max) => z.string({ message }).trim().min(min, message).max(max, `Use ${max} characters or fewer`);

export const incidentSchema = z.object({
  title: text('Say in a few words what happened', 2, 120),
  severity: z.enum(['near_miss', 'minor', 'serious', 'critical'], { message: 'Choose how bad it was' }),
  happenedOn: z.iso.date('Choose the day'),
  happenedAt: z.string({ message: 'Choose the time' }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose the time'),
  place: optional(120),
  description: text('Describe what happened', 5, 4000),
  injured: optional(300),
  firstResponse: optional(1000),
});
export const newIncidentSchema = incidentSchema.extend({ projectId: z.uuid('Choose a project') });
export const witnessSchema = z.object({ name: text('Write the full name', 2, 120), contact: optional(120), statement: optional(2000) });
export const actionSchema = z.object({
  task: text('Say what has to be done', 2, 300),
  assignedTo: z.uuid('Choose who does it'),
  dueOn: z.iso.date('Choose a day'),
});
export const doneSchema = z.object({ done: z.boolean() });
export const regulatorSchema = z.object({
  toldOn: z.preprocess(emptyToNull, z.iso.date('Choose the day').nullable()),
  reference: optional(60),
}).refine((v) => !v.reference || v.toldOn, { message: 'Choose the day', path: ['toldOn'] });
