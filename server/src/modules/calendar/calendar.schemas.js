import { z } from 'zod';

export const eventSchema = z.object({
  title: z.string({ message: 'Enter a title' }).trim().min(2, 'Enter a title').max(120, 'Use 120 characters or fewer'),
  day: z.iso.date('Choose a day').refine((v) => v >= '2000-01-01' && v < '2100-01-01', 'Choose a day'),
  startTime: z.preprocess((v) => v || null, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time such as 09:30').nullable()),
  projectId: z.preprocess((v) => v || null, z.uuid('Choose a project').nullable()),
  notes: z.string().trim().max(1000, 'Use 1,000 characters or fewer').nullable().optional().transform((v) => v || null),
});
