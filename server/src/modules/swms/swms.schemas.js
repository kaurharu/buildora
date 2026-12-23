import { z } from 'zod';

const line = (message, max) => z.string({ message }).trim().min(2, message).max(max, `Use ${max} characters or fewer`);
const optional = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullish().transform((v) => v || null);

export const draftSchema = z.object({
  title: line('Give it a name, for example Painting at heights', 120),
  steps: z.array(z.object({
    task: line('Say what the worker does', 300),
    hazards: line('Say what can go wrong', 1000),
    controls: line('Say how to work safely', 1000),
  })).max(30, 'Use 30 steps or fewer').default([]),
  gear: optional(500),
  changeNote: optional(500),
  reviewOn: z.iso.date('Choose a date'),
});
export const newSwmsSchema = draftSchema.extend({ tradeId: z.uuid('Choose a trade') });
export const projectsSchema = z.object({ projectIds: z.array(z.uuid('Choose projects from the list')).max(500).transform((v) => [...new Set(v)]) });
export const revisionSchema = z.object({ revisionId: z.uuid('Open the SWMS again') });
