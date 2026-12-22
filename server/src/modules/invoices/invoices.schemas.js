import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';

const optionalText = (max) =>
  z.preprocess((v) => (v === '' || v === undefined ? null : v), z.string().trim().max(max, `Use ${max} characters or fewer`).nullable()).transform((v) => v || null);

export const invoiceSchema = z.object({
  projectId: z.uuid('Choose a project'),
  clientId: z.uuid('Choose a client'),
  dueOn: z.iso.date('Choose the last day to pay'),
  notes: optionalText(2000),
  paymentDetails: optionalText(500),
  lines: z.array(z.object({
    description: z.string({ message: 'Describe the work' }).trim().min(2, 'Describe the work').max(200, 'Use 200 characters or fewer'),
    amount: price.refine((v) => v !== null && Number(v) > 0, 'Enter an amount, for example 10580'),
  }), { message: 'Add at least one line' }).min(1, 'Add at least one line').max(50, 'An invoice can have up to 50 lines'),
});
