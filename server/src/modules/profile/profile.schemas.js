import { z } from 'zod';
import { isValidAbn, isValidAcn } from '../../lib/abn.js';
import { ALLOWED_TYPES, MAX_FILE_BYTES } from '../../lib/storage.js';
import { LOGO_TYPES } from './logo.service.js';
import { AVATAR_TYPES } from './avatar.service.js';

const optional = (max, message) =>
  z.string().trim().max(max, message).nullable().optional().transform((v) => (v ? v : null));
const digitsOnly = (v) => (typeof v === 'string' ? v.replace(/\s/g, '') : v);
const emptyToNull = (v) => (v === '' ? null : v);

// The login email is not here on purpose: it stays read-only (it is how the user signs in)
export const personalSchema = z.object({
  fullName: z.string({ message: 'Enter your full name' }).trim().min(2, 'Enter your full name').max(120),
  preferredName: optional(60, 'Use 60 characters or fewer'),
  phone: optional(30, 'Use 30 characters or fewer'),
  homeAddress: optional(300, 'Use 300 characters or fewer'),
});

// FR-USR-09: Business tab
export const businessSchema = z.object({
  businessName: z.string({ message: 'Enter the business name' }).trim().min(2, 'Enter the business name').max(120),
  abn: z.preprocess((v) => emptyToNull(digitsOnly(v)), z.string().nullable().optional()
    .refine((v) => !v || /^\d{11}$/.test(v), 'ABN must have 11 digits')
    .refine((v) => !v || !/^\d{11}$/.test(v) || isValidAbn(v), 'This ABN is not valid. Check the digits.')),
  acn: z.preprocess((v) => emptyToNull(digitsOnly(v)), z.string().nullable().optional()
    .refine((v) => !v || /^\d{9}$/.test(v), 'ACN must have 9 digits')
    .refine((v) => !v || !/^\d{9}$/.test(v) || isValidAcn(v), 'This ACN is not valid. Check the digits.')),
  businessAddress: optional(300, 'Use 300 characters or fewer'),
  suburb: optional(80, 'Use 80 characters or fewer'),
  state: z.preprocess(emptyToNull, z.enum(['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'], { message: 'Choose a state' }).nullable().optional().transform((v) => v || null)),
  gstRegistered: z.boolean().optional().default(false),
}).refine((v) => !v.gstRegistered || v.abn, { message: 'A business registered for GST needs an ABN', path: ['abn'] });

// FR-USR-10: Licences and credentials
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date');
export const licenceSchema = z.object({
  type: z.string({ message: 'Choose a type' }).trim().min(2, 'Choose a type').max(80),
  number: optional(60, 'Use 60 characters or fewer'),
  expiresOn: z.preprocess(emptyToNull, isoDate.nullable().optional()),
  forBusiness: z.boolean().optional().default(false),
});

export const licenceFileSchema = z.object({
  fileName: z.string({ message: 'Choose a file' }).trim().min(1, 'Choose a file').max(200),
  mimeType: z.enum(Object.keys(ALLOWED_TYPES), { message: 'Only PDF or photo files are allowed' }),
  sizeBytes: z.coerce.number().int().min(1, 'The file is empty').max(MAX_FILE_BYTES, 'The file is larger than 10 MB'),
});

export const logoSchema = licenceFileSchema.extend({
  mimeType: z.enum(LOGO_TYPES, { message: 'Choose a PNG or JPEG picture' }),
});

export const avatarSchema = licenceFileSchema.extend({
  mimeType: z.enum(AVATAR_TYPES, { message: 'Choose a JPEG, PNG or WebP picture' }),
});

// FR-USR-11: Emergency contacts
export const contactSchema = z.object({
  name: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name').max(120),
  relationship: z.string({ message: 'Enter the relationship' }).trim().min(2, 'Enter the relationship, like Partner').max(60),
  phone: z.string({ message: 'Enter a phone number' }).trim().regex(/^[0-9 +()-]{6,30}$/, 'Enter a phone number'),
});
