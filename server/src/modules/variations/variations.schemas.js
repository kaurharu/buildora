import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const zeroIfEmpty = (v) => (v === '' || v === null || v === undefined ? 0 : v);

export const requestSchema = z.object({
  projectId: z.uuid('Choose a project'),
  title: z.string({ message: 'Enter a short name' }).trim().min(2, 'Enter a short name, for example Bigger window').max(120, 'Use 120 characters or fewer'),
  description: z.string({ message: 'Describe the change' }).trim().min(1, 'Describe the change').max(2000, 'Use 2000 characters or fewer'),
});

// pricedAt: the price that was on screen
const pricedAt = z.iso.datetime('Open the variation again');
const reason = (message) => z.string({ message }).trim().min(1, message).max(1000, 'Use 1000 characters or fewer');
export const acceptSchema = z.object({ pricedAt });
export const declineSchema = z.object({ pricedAt, reason: z.preprocess(emptyToNull, z.string().trim().max(1000, 'Use 1000 characters or fewer').nullable()).transform((v) => v || null) });
export const approveSchema = z.object({ pricedAt, reason: reason('Write how the client agreed') });
export const rejectSchema = z.object({ reason: reason('Write a reason for the client') });

export const priceSchema = z.object({
  costAmount: price.refine((v) => v !== null, 'Enter your cost, or 0 if it costs nothing'),
  markupPct: z.preprocess(
    zeroIfEmpty,
    z.coerce.number({ message: 'Enter a percentage from 0 to 200' }).min(0, 'Enter a percentage from 0 to 200').max(200, 'Enter a percentage from 0 to 200')
      .refine((v) => Number(v.toFixed(1)) === v, 'Use one decimal at most, for example 12.5'),
  ),
  extraDays: z.preprocess(zeroIfEmpty, z.coerce.number({ message: 'Enter whole days, for example 5' }).int('Enter whole days, for example 5').min(0, 'Enter 0 or more days').max(365, 'Enter 365 days or fewer')),
  costCodeId: z.preprocess(emptyToNull, z.uuid('Choose a cost code').nullable()),
  reply: z.preprocess(emptyToNull, z.string().trim().max(2000, 'Use 2000 characters or fewer').nullable()).transform((v) => v || null),
});
