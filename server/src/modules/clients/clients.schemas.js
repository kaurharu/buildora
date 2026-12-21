import { z } from 'zod';

const optionalText = (max) => z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const createClientSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(120),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  phone: optionalText(30),
  postalAddress: optionalText(300),
  notes: optionalText(2000),
  temporaryPassword: optionalText(100),
});

export const updateClientSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the full name').max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    postalAddress: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
