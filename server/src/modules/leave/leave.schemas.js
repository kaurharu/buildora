import { z } from 'zod';

const hours = (message) => z.string({ message }).trim().regex(/^\d{1,4}(\.\d{1,2})?$/, message).transform(Number);

export const requestSchema = z.object({
  type: z.enum(['annual', 'personal', 'unpaid', 'unavailable'], 'Choose the kind of leave'),
  firstDay: z.iso.date('Choose the first day'),
  lastDay: z.iso.date('Choose the last day'),
  hours: z.preprocess((v) => (v === '' || v === null ? undefined : v), hours('Enter hours, for example 38').optional()),
  note: z.string().trim().max(300, 'Use 300 characters or fewer').optional().transform((v) => v || null),
}).refine((v) => v.lastDay >= v.firstDay, { path: ['lastDay'], message: 'The last day must be on or after the first day' });

export const declineSchema = z.object({
  reason: z.string({ message: 'Say why' }).trim().min(3, 'Say why, for example We pour the slab that week').max(300, 'Use 300 characters or fewer'),
});

export const balanceSchema = z.object({
  from: z.iso.date('Choose a day'),
  annualHours: hours('Enter hours, for example 76'),
  personalHours: hours('Enter hours, for example 38'),
});
