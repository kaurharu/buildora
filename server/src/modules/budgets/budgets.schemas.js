import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';

// "$642,000" arrives as "642000". Money stays text all the way to PostgreSQL's numeric type.
const aboveZero = (v) => v === null || Number(v) > 0;

export const budgetSchema = z.object({
  targetAmount: price.refine((v) => v !== null && Number(v) > 0, 'Enter what you plan to spend, for example 642000'),
  contractPrice: price.refine(aboveZero, 'Enter an amount above 0, or leave it empty'),
  contingencyPct: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : v),
    z.coerce.number({ message: 'Enter a percentage from 0 to 50' }).min(0, 'Enter a percentage from 0 to 50').max(50, 'Enter a percentage from 0 to 50')
      .refine((v) => Number(v.toFixed(1)) === v, 'Use one decimal at most, for example 7.5'),
  ),
  // A cost code left empty or at 0 simply has no line
  lines: z.array(z.object({ costCodeId: z.uuid('Choose a cost code'), targetAmount: price }))
    .max(500)
    .default([])
    .refine((lines) => new Set(lines.map((l) => l.costCodeId)).size === lines.length, 'Use each cost code once'),
});
