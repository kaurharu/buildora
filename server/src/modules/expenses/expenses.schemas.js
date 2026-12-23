import { z } from 'zod';
import { ALLOWED_TYPES, MAX_FILE_BYTES } from '../../lib/storage.js';
import { price } from '../materials/materials.schemas.js';

export const categorySchema = z.object({
  name: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name, for example Tools').max(60, 'Use 60 characters or fewer'),
  costCodeId: z.preprocess((v) => v || null, z.uuid('Choose a cost code').nullable()),
});

export const claimSchema = z.object({
  projectId: z.uuid('Choose a project'),
  categoryId: z.uuid('Choose a category'),
  spentOn: z.iso.date('Choose the day on the receipt'),
  description: z.string({ message: 'Say what you bought' }).trim().min(2, 'Say what you bought').max(300, 'Use 300 characters or fewer'),
  amount: price.refine((v) => v !== null && Number(v) > 0, 'Enter the total you paid, for example 55'),
  gstAmount: price.refine((v) => v !== null, 'Enter the GST on the receipt, or 0'),
  paymentDetails: z.string({ message: 'Say where to send the money' }).trim().min(5, 'Say where to send the money: account name, BSB and account number').max(500, 'Use 500 characters or fewer'),
});

// The same receipt, paid by a subcontractor (H8)
export const jobExpenseSchema = claimSchema.omit({ projectId: true, categoryId: true, paymentDetails: true }).extend({
  payWith: z.enum(['separate', 'claim'], { message: 'Choose how you want to be paid' }),
  paymentDetails: z.string().trim().max(500, 'Use 500 characters or fewer').nullish().transform((v) => v || null),
}).refine((v) => v.payWith === 'claim' || v.paymentDetails?.length >= 5, { message: 'Say where to send the money: account name, BSB and account number', path: ['paymentDetails'] });

export const receiptSchema = z.object({
  fileName: z.string({ message: 'Choose a file' }).trim().min(1, 'Choose a file').max(200, 'The file name is too long'),
  mimeType: z.enum(Object.keys(ALLOWED_TYPES), { message: 'Choose a photo or a PDF' }),
  sizeBytes: z.coerce.number().int().min(1, 'The file is empty').max(MAX_FILE_BYTES, 'The file is larger than 10 MB'),
});

export const costCodeSchema = z.object({ costCodeId: z.uuid('Choose a cost code') });
