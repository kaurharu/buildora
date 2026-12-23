import { z } from 'zod';

export const createSchema = z.object({
  firstDay: z.iso.date('Choose the first week'),
  weeks: z.union([z.literal(1), z.literal(2)], { message: 'Choose one week or two weeks' }),
  payOn: z.iso.date('Choose the payday'),
});

export const claimsSchema = z.object({ includeClaims: z.boolean() });

export const extraSchema = z.object({
  userId: z.uuid('Choose a person'),
  label: z.string({ message: 'Say what it is for' }).trim().min(2, 'Say what it is for, for example Travel allowance').max(80, 'Use 80 characters or fewer'),
  amount: z.string({ message: 'Enter the amount' }).trim()
    .regex(/^\d{1,6}(\.\d{1,2})?$/, 'Enter dollars and cents, for example 50.00').refine((v) => Number(v) > 0, 'Enter an amount above zero'),
  withSuper: z.boolean({ message: 'Choose yes or no' }),
});

// The totals on screen: if anything changed meanwhile, nothing is finalised
const seen = z.string().regex(/^\d+\.\d{2}$/);
export const finaliseSchema = z.object({ gross: seen, net: seen });

// No date: the super is not paid after all
export const superSchema = z.object({ paidOn: z.iso.date('Choose the day you paid').nullable() });

export const reopenSchema = z.object({
  reason: z.string({ message: 'Say why' }).trim().min(3, 'Say why').max(300, 'Use 300 characters or fewer'),
});
