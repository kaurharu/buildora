import { z } from 'zod';

const quantity = z.preprocess(
  (v) => (typeof v === 'number' ? String(v) : typeof v === 'string' ? v.replace(/[,\s]/g, '') : v),
  z.string({ message: 'Enter a quantity' })
    .regex(/^\d{1,8}(\.\d{1,2})?$/, 'Enter a quantity such as 12 or 2.5')
    .refine((v) => Number(v) > 0, 'Enter a quantity above 0'),
);

export const orderSchema = z.object({
  supplierId: z.uuid('Choose a supplier'),
  projectId: z.uuid('Choose a project'),
  deliverOn: z.iso.date('Choose a delivery date'),
  timeOfDay: z.enum(['any', 'morning', 'afternoon']).default('any'),
  notes: z.string().trim().max(2000, 'Use 2000 characters or fewer').nullable().optional().transform((v) => v || null),
  items: z.array(z.object({ materialId: z.uuid('Choose a material'), quantity }), { message: 'Tick at least one item' })
    .min(1, 'Tick at least one item')
    .max(200, 'An order can have up to 200 items')
    .refine((items) => new Set(items.map((i) => i.materialId)).size === items.length, 'Each material can be on the order once'),
});
