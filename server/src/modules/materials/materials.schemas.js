import { z } from 'zod';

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
const price = z.preprocess(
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
