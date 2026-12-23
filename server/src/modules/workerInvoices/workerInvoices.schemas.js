import { z } from 'zod';

export const submitSchema = z.object({
  // The total on the worker's screen: if it is no longer right, nothing is sent
  total: z.string({ message: 'Refresh the page' }).regex(/^\d{1,10}\.\d{2}$/, 'Refresh the page'),
  dueOn: z.iso.date('Choose the last day to pay'),
  paymentDetails: z.string({ message: 'Say how to pay you' }).trim().min(5, 'Say how to pay you: account name, BSB and account number').max(500, 'Use 500 characters or fewer'),
  note: z.string().trim().max(1000, 'Use 1000 characters or fewer').optional().transform((v) => v || null),
});
