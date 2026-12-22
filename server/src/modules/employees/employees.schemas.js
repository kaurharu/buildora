import { z } from 'zod';
import { addDays, todayLocal } from '../../lib/dates.js';

// An empty box in the form means "not filled in"
const optional = (schema) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable());

export const recordSchema = z.object({
  jobTitle: optional(z.string().trim().min(2, 'Enter a job title, for example Carpenter').max(80, 'Use 80 characters or fewer')),
  startedOn: optional(z.iso.date('Choose a date')),
  employmentBasis: optional(z.enum(['full_time', 'part_time', 'casual'], 'Choose full time, part time or casual')),
  jobReady: z.boolean({ message: 'Choose yes or no' }),
});

// The limits only catch typing mistakes, such as 2062 instead of 2026
const inRange = (date) => date >= addDays(todayLocal(), -730) && date <= addDays(todayLocal(), 365);

export const rateSchema = z.object({
  hourlyRate: z.string({ message: 'Enter the hourly rate' }).trim()
    .regex(/^\d{1,4}(\.\d{1,2})?$/, 'Enter dollars and cents, for example 42.50')
    .refine((v) => Number(v) > 0, 'Enter a rate above zero'),
  effectiveFrom: z.iso.date('Choose the first day of this rate')
    .refine(inRange, 'Choose a day in the last two years or the next year'),
});
