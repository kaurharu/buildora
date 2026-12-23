import { z } from 'zod';

const base = {
  title: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name').max(80, 'Use 80 characters or fewer'),
  dueOn: z.iso.date('Choose a day'),
  repeatMonths: z.preprocess((v) => (v === '' || v === undefined ? null : v), z.coerce.number('Enter a number of months').int('Enter whole months').min(1, 'Use 1 to 120 months').max(120, 'Use 1 to 120 months').nullable()),
};
export const checkSchema = z.object(base);
export const newCheckSchema = z.object({ ...base, kind: z.enum(['service', 'paper'], { message: 'Choose service or paper' }) });

export const doneSchema = z.object({
  doneOn: z.iso.date('Choose the day it was done'),
  nextDue: z.iso.date('Choose the next day'),
  note: z.string().trim().max(500, 'Use 500 characters or fewer').nullable().optional().transform((v) => v || null),
}).refine((v) => v.nextDue > v.doneOn, { path: ['nextDue'], message: 'This must be after the day it was done' });
