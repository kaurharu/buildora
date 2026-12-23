import { z } from 'zod';
import { todayLocal } from '../../lib/dates.js';
import { price } from '../materials/materials.schemas.js';

const optional = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullable().optional().transform((v) => v || null);

export const hireSchema = z.object({
  machine: z.string({ message: 'Enter what you need' }).trim().min(2, 'Enter what you need').max(120, 'Use 120 characters or fewer'),
  supplierId: z.uuid('Choose a company'),
  projectId: z.uuid('Choose a project'),
  costCodeId: z.preprocess((v) => v || null, z.uuid('Choose a cost code').nullable()),
  firstDay: z.iso.date('Choose the first day').refine((v) => v >= todayLocal(), 'Choose a day from today on'),
  lastDay: z.iso.date('Choose the last day'),
  notes: optional(1000),
}).refine((v) => v.lastDay >= v.firstDay, { path: ['lastDay'], message: 'The last day must not be before the first day' });

const needed = (message) => price.refine((v) => v !== null, message);
export const quoteSchema = z.object({
  dayRate: needed('Enter the price per day'),
  deliveryFee: needed('Enter 0 if delivery is free'),
});

export const returnSchema = z.object({
  returnedOn: z.iso.date('Choose the day').refine((v) => v <= todayLocal(), 'This day has not come yet'),
  rating: z.number('Choose 1 to 5 stars').int().min(1, 'Choose 1 to 5 stars').max(5, 'Choose 1 to 5 stars'),
  ratingNote: optional(500),
});

export const costCodeSchema = z.object({ costCodeId: z.preprocess((v) => v || null, z.uuid('Choose a cost code').nullable()) });
