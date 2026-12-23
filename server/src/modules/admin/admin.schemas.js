import { z } from 'zod';
import { isValidAbn } from '../../lib/abn.js';

const optionalText = (max) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const createTenantSchema = z.object({
  businessName: z.string().trim().min(2, 'Enter the business name').max(120),
  abn: z
    .string()
    .optional()
    .transform((v) => (v ? v.replace(/\s/g, '') : undefined))
    .refine((v) => v === undefined || /^\d{11}$/.test(v), 'ABN must have 11 digits')
    .refine((v) => v === undefined || !/^\d{11}$/.test(v) || isValidAbn(v), 'This ABN is not valid. Check the digits.'),
  tradeIds: z.array(z.uuid('Choose a trade from the list')).min(1, 'Choose at least one trade').max(20),
  ownerFullName: z.string().trim().min(2, "Enter the owner's full name").max(120),
  ownerEmail: z.string().trim().toLowerCase().email('Enter a valid email address'),
  ownerPhone: optionalText(30),
  temporaryPassword: optionalText(100),
});

export const invitePermissionSchema = z.object({ allowed: z.boolean({ message: 'Choose yes or no' }) });

export const suspendSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a reason for the suspension').max(500),
});

export const tradeCreateSchema = z.object({
  name: z.string().trim().min(2, 'Enter a trade name').max(60),
});

export const tradeUpdateSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a trade name').max(60).optional(),
    status: z.enum(['active', 'archived']).optional(),
  })
  .refine((v) => v.name !== undefined || v.status !== undefined, 'Nothing to change');

export const templateUpdateSchema = z.object({
  introLine: z.string().trim().min(5, 'Enter the intro line').max(500),
  body: z
    .string()
    .trim()
    .min(10)
    .max(3000)
    .refine((b) => b.includes('{temporary_password}') && b.includes('{login_email}'), 'The message must keep {login_email} and {temporary_password}'),
});

export const resetByEmailSchema = z.object({ email: z.string().trim().toLowerCase().email('Enter a valid email address') });

export const planCreateSchema = z.object({
  name: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name').max(60, 'Use 60 characters or fewer'),
  description: z.string().trim().max(300, 'Use 300 characters or fewer').optional().transform((v) => v || null),
  monthPrice: z.string({ message: 'Enter a price' }).trim().regex(/^\d{1,6}(\.\d{1,2})?$/, 'Enter a price, for example 49 or 49.50'),
});
export const planUpdateSchema = planCreateSchema.extend({ status: z.enum(['active', 'archived']) });
const emptyToNull = (v) => v || null;
export const tenantPlanSchema = z.object({
  planId: z.preprocess(emptyToNull, z.uuid('Choose a plan').nullable()),
  paidUntil: z.preprocess(emptyToNull, z.iso.date('Choose a day').nullable()),
});
