import { z } from 'zod';

const time = (message) => z.string({ message }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);

export const shiftSchema = z.object({
  userId: z.uuid('Choose a person'),
  projectId: z.uuid('Choose a project'),
  days: z.array(z.iso.date()).min(1, 'Choose at least one day').max(7).transform((days) => [...new Set(days)].sort()),
  startsAt: time('Enter the start time'),
  endsAt: time('Enter the end time'),
  note: z.string().trim().max(200, 'Use 200 characters or fewer').optional().transform((v) => v || null),
}).refine((v) => v.endsAt > v.startsAt, { path: ['endsAt'], message: 'The end must be after the start' });

export const copySchema = z.object({ week: z.iso.date('Choose a week') });
