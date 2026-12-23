import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';

const tidy = (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.replace(/[,\s]/g, '') : v);
const amount = z.string({ message: 'Enter a quantity' }).regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter a quantity such as 12 or 2.5');
const quantity = z.preprocess(tidy, amount.refine((v) => Number(v) > 0, 'Enter a quantity above 0'));
const quantityOrZero = z.preprocess(tidy, amount);

export const replySchema = z.object({
  body: z.string().trim().min(1, 'Write a message').max(10_000, 'Use 10,000 characters or fewer'),
});

export const emailSchema = z.object({
  to: z.string().trim().max(254, 'This email is too long').pipe(z.email('Enter one valid email address')),
  subject: z.string().trim().min(1, 'Enter a subject').max(200, 'Use 200 characters or fewer').regex(/^[^\r\n]*$/, 'The subject must be one line'),
  body: z.string().trim().min(1, 'Write a message').max(10_000, 'Use 10,000 characters or fewer'),
});

export const sendSchema = emailSchema.extend({ remind: z.boolean().default(false) });

export const statusSchema = z.object({ action: z.enum(['confirm', 'dispatch', 'undo'], 'Choose what happened') });

export const pricesSchema = z.object({
  items: z.array(z.object({ materialId: z.uuid(), unitPrice: price, priceIncludesGst: z.boolean() })).min(1).max(200),
});

export const deliverySchema = z.object({
  // requestId: this save, so a second try counts once. replaces: the save the person was looking at, null for none.
  requestId: z.uuid().optional(),
  replaces: z.uuid().nullable().default(null),
  deliveredOn: z.iso.date('Choose the day it arrived'),
  docketFileId: z.uuid().nullable().optional().transform((v) => v || null),
  notes: z.string().trim().max(2000, 'Use 2000 characters or fewer').nullable().optional().transform((v) => v || null),
  items: z.array(
    z.object({ materialId: z.uuid(), received: quantityOrZero, damaged: quantityOrZero })
      .refine((i) => Number(i.damaged) <= Number(i.received), { path: ['damaged'], message: 'Damaged cannot be more than received' }),
  ).min(1).max(200),
});

const costCodeId = z.preprocess((v) => v || null, z.uuid('Choose a cost code').nullable());
export const costCodeSchema = z.object({ costCodeId });

export const orderSchema = z.object({
  supplierId: z.uuid('Choose a supplier'),
  projectId: z.uuid('Choose a project'),
  costCodeId,
  deliverOn: z.iso.date('Choose a delivery date'),
  timeOfDay: z.enum(['any', 'morning', 'afternoon']).default('any'),
  notes: z.string().trim().max(2000, 'Use 2000 characters or fewer').nullable().optional().transform((v) => v || null),
  items: z.array(z.object({ materialId: z.uuid('Choose a material'), quantity }), { message: 'Tick at least one item' })
    .min(1, 'Tick at least one item')
    .max(200, 'An order can have up to 200 items')
    .refine((items) => new Set(items.map((i) => i.materialId)).size === items.length, 'Each material can be on the order once'),
});
