import { z } from 'zod';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const decimal = (max, label) =>
  z.preprocess(emptyToNull, z.coerce.number({ message: `Enter ${label} as a number` }).positive(`${label} must be more than 0`).max(max).nullable());
const count = (label) =>
  z.preprocess(emptyToNull, z.coerce.number({ message: `Enter ${label} as a whole number` }).int(`Enter ${label} as a whole number`).min(0).max(99).nullable());

// 1.4: area and dimensions (every field optional; empty clears it)
export const dimensionsSchema = z.object({
  landAreaM2: decimal(99_999_999, 'Land area'),
  floorAreaM2: decimal(99_999_999, 'Floor area'),
  frontageM: decimal(999_999, 'Frontage'),
  depthM: decimal(999_999, 'Depth'),
  storeys: z.preprocess(emptyToNull, z.coerce.number().int('Whole number').min(1, '1 or more').max(99).nullable()),
  bedrooms: count('bedrooms'),
  bathrooms: count('bathrooms'),
  carSpaces: count('car spaces'),
});

// 1.5 and 1.6: one specification line
export const specItemSchema = z.object({
  side: z.enum(['interior', 'exterior'], { message: 'Choose interior or exterior' }),
  category: z.string({ message: 'Choose a category' }).trim().min(2, 'Choose a category').max(60),
  description: z.string({ message: 'Describe the item' }).trim().min(1, 'Describe the item').max(500),
});
export const specItemUpdateSchema = specItemSchema.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to change');

// 1.7: save a project's stages or specification as a template, or apply one
export const saveTemplateSchema = z.object({
  name: z.string({ message: 'Name the template' }).trim().min(2, 'Name the template').max(80),
  projectId: z.uuid('Choose a project'),
});
export const applyTemplateSchema = z.object({ templateId: z.uuid('Choose a template') });
