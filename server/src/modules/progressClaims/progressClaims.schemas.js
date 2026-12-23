import { z } from 'zod';

export const claimSchema = z.object({
  jobId: z.uuid('Open the job again'),
  kind: z.enum(['progress', 'retention']),
  percentDone: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number({ message: 'Enter a percentage from 1 to 100' })
    .positive('Enter a percentage from 1 to 100').max(100, 'Enter a percentage from 1 to 100')
    .refine((v) => Number(v.toFixed(1)) === v, 'Use one decimal at most, for example 37.5').optional()),
  // The total on the screen: if it is no longer right, nothing is sent
  total: z.string({ message: 'Refresh the page' }).regex(/^\d{1,10}\.\d{2}$/, 'Refresh the page'),
  dueOn: z.iso.date('Choose the last day to pay'),
  paymentDetails: z.string({ message: 'Say how to pay you' }).trim().min(5, 'Say how to pay you: account name, BSB and account number').max(500, 'Use 500 characters or fewer'),
  note: z.string().trim().max(1000, 'Use 1000 characters or fewer').optional().transform((v) => v || null),
}).refine((v) => v.kind === 'retention' || v.percentDone, { message: 'Enter a percentage from 1 to 100', path: ['percentDone'] });
