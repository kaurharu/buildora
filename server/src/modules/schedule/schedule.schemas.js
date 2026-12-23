import { z } from 'zod';
import { daysBetween } from '../../lib/dates.js';

const day = (message) => z.iso.date(message).refine((v) => v >= '2000-01-01' && v < '2100-01-01', message);

export const stagePlanSchema = z.object({
  startsOn: day('Choose the first day'),
  endsOn: day('Choose the last day'),
  afterIds: z.array(z.uuid()).max(100).transform((ids) => [...new Set(ids)]),
}).refine((v) => v.endsOn >= v.startsOn, { path: ['endsOn'], message: 'The last day must not be before the first day' })
  .refine((v) => daysBetween(v.startsOn, v.endsOn) < 1100, { path: ['endsOn'], message: 'A stage can take three years at most' });
