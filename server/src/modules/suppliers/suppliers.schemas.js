import { z } from 'zod';
import { isValidAbn } from '../../lib/abn.js';

const optional = (max) =>
  z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);

// Used for both adding and editing: the form always sends every field
export const supplierSchema = z.object({
  businessName: z.string({ message: 'Enter the business name' }).trim().min(2, 'Enter the business name').max(120, 'Use 120 characters or fewer'),
  contactName: optional(120),
  businessType: optional(80),
  products: optional(1000),
  // Required: orders are emailed to this address
  email: z.string({ message: 'Enter an email address' }).trim().toLowerCase().max(254).email('Enter a valid email address'),
  phone: optional(30),
  abn: z.preprocess(
    (v) => (typeof v === 'string' ? v.replace(/\s/g, '') || null : v),
    z.string().nullable().optional()
      .refine((v) => !v || isValidAbn(v), 'This ABN is not valid. Check the 11 digits.')
      .transform((v) => v || null),
  ),
  address: optional(300),
  notes: optional(2000),
});
