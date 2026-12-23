import { z } from 'zod';
import { todayLocal } from '../../lib/dates.js';
import { price } from '../materials/materials.schemas.js';

export const CATEGORIES = ['vehicle', 'machine', 'power_tool', 'hand_tool', 'access', 'other'];

const optional = (max) =>
  z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);

// Used for both adding and editing: the form always sends every field
export const assetSchema = z.object({
  name: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name').max(120, 'Use 120 characters or fewer'),
  category: z.enum(CATEGORIES, { message: 'Choose a type' }),
  makeModel: optional(120),
  serialNumber: optional(60),
  purchasedOn: z.preprocess(
    (v) => (v === '' || v === undefined ? null : v),
    z.iso.date('Enter a date').refine((v) => v <= todayLocal(), 'This day is in the future').nullable(),
  ),
  purchasePrice: price,
  keptAt: optional(120),
  notes: optional(2000),
});

export const bookingSchema = z.object({
  projectId: z.uuid('Choose a project'),
  firstDay: z.iso.date('Choose the first day'),
  lastDay: z.iso.date('Choose the last day'),
  note: optional(200),
}).refine((v) => v.lastDay >= v.firstDay, { path: ['lastDay'], message: 'The last day must not be before the first day' });
