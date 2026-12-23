import { z } from 'zod';
import { MAX_FILE_BYTES } from '../../lib/storage.js';
import { addDays, todayLocal } from '../../lib/dates.js';

const optional = (max) =>
  z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);
const name = (max) => z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name').max(max, `Use ${max} characters or fewer`);
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const optionalId = (message) => z.preprocess(emptyToNull, z.uuid(message).nullable());

export const categorySchema = z.object({ name: name(60), parentId: optionalId('Choose a category') });
export const renameCategorySchema = z.object({ name: name(60) });

export const itemTypeSchema = z.object({
  name: name(60),
  unit: z.string({ message: 'Enter a unit' }).trim().min(1, 'Enter a unit, for example m or box').max(20, 'Use 20 characters or fewer'),
});

// The price stays text all the way to PostgreSQL's numeric type, so no cents are lost to rounding
export const price = z.preprocess(
  (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.replace(/[$,\s]/g, '') || null : v ?? null),
  z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, 'Enter a price such as 7.80').nullable(),
);

export const materialSchema = z.object({
  name: name(120),
  categoryId: z.uuid('Choose a category'),
  itemTypeId: z.uuid('Choose an item type'),
  supplierId: optionalId('Choose a supplier'),
  dimensions: optional(200),
  specification: optional(2000),
  unitPrice: price,
  priceIncludesGst: z.boolean().optional().default(false),
  notes: optional(2000),
});

// A price a supplier told us (E10)
export const quoteSchema = z.object({
  supplierId: z.uuid('Choose a supplier'),
  unitPrice: price.refine((v) => v !== null, 'Enter a price such as 7.80'),
  priceIncludesGst: z.boolean().optional().default(false),
  day: z.iso.date('Choose a day')
    .refine((d) => d <= todayLocal(), 'Choose today or an earlier day')
    .refine((d) => d >= addDays(todayLocal(), -1826), 'Choose a day in the last 5 years'),
  note: optional(200),
});

// Formats every browser can show. The app turns phone photos into JPEG before sending.
export const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const pictureSchema = z.object({
  fileName: z.string({ message: 'Choose a picture' }).trim().min(1, 'Choose a picture').max(200, 'The file name is too long'),
  mimeType: z.enum(PICTURE_TYPES, { message: 'Choose a JPEG, PNG or WebP picture' }),
  sizeBytes: z.coerce.number().int().min(1, 'The file is empty').max(MAX_FILE_BYTES, 'The picture is larger than 10 MB'),
});
