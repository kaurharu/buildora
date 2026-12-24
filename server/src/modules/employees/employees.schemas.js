import { z } from 'zod';
import { jobRolesField } from '../jobRoles/jobRoles.js';
import { addDays, todayLocal } from '../../lib/dates.js';

// An empty box in the form means "not filled in"
const optional = (schema) => z.preprocess((v) => (v === '' || v === undefined ? null : v), schema.nullable());

export const recordSchema = z.object({
  jobTitle: optional(z.string().trim().min(2, 'Enter a job title, for example Carpenter').max(80, 'Use 80 characters or fewer')),
  jobRoles: jobRolesField, // left out: the roles stay as they are
  startedOn: optional(z.iso.date('Choose a date')),
  employmentBasis: optional(z.enum(['full_time', 'part_time', 'casual'], 'Choose full time, part time or casual')),
  // What the person answered on their TFN declaration. The number itself is never asked for or stored.
  taxScale: optional(z.enum(['threshold', 'no_threshold', 'no_tfn'], 'Choose how this person is taxed')),
  superFund: optional(z.string().trim().min(2, 'Enter the name of the fund').max(100, 'Use 100 characters or fewer')),
  extraTax: z.preprocess((v) => (v === '' || v === undefined || v === null ? 0 : v), z.coerce.number('Enter whole dollars, for example 20').int('Enter whole dollars, for example 20').min(0, 'Enter zero or more').max(5000, 'Check this amount')),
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
