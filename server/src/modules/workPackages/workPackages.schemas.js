import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const optionalId = (message) => z.preprocess(emptyToNull, z.uuid(message).nullable());
const optionalDate = z.preprocess(emptyToNull, z.iso.date('Choose a date').nullable());

const reason = (message) => z.string(message ? { message } : undefined).trim().max(500, 'Use 500 characters or fewer');
export const cancelSchema = z.object({ reason: reason('Write a short reason').min(1, 'Write a short reason') });
export const declineSchema = z.object({ reason: reason().optional().transform((v) => v || null) });
// The version of the job that is on the subcontractor's screen: it must be the same one that is saved
export const acceptSchema = z.object({ sentAt: z.iso.datetime({ message: 'Open the job again' }) });
export const costCodeSchema = z.object({ costCodeId: optionalId('Choose a cost code') });

// Only the trade is needed at first. The rest can be filled in while the job is being planned.
export const workPackageSchema = z.object({
  tradeId: z.uuid('Choose a trade'),
  inHouse: z.boolean().optional().default(false),
  subcontractorId: optionalId('Choose a subcontractor from your list'),
  stageId: optionalId('Choose a stage'),
  costCodeId: optionalId('Choose a cost code'),
  scope: z.preprocess(emptyToNull, z.string().trim().max(4000, 'Use 4000 characters or fewer').nullable()).transform((v) => v || null),
  startsOn: optionalDate,
  endsOn: optionalDate,
  agreedPrice: price.refine((v) => v === null || Number(v) > 0, 'Enter an amount above 0, or leave it empty'),
  retentionPct: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : v),
    z.coerce.number({ message: 'Enter a percentage from 0 to 20' }).min(0, 'Enter a percentage from 0 to 20').max(20, 'Enter a percentage from 0 to 20')
      .refine((v) => Number(v.toFixed(1)) === v, 'Use one decimal at most, for example 2.5'),
  ),
})
  .refine((v) => !v.startsOn || !v.endsOn || v.endsOn >= v.startsOn, { message: 'The finish must be on or after the start', path: ['endsOn'] })
  // Our own team has no agreed price or retention
  .transform((v) => (v.inHouse ? { ...v, subcontractorId: null, agreedPrice: null, retentionPct: 0 } : v));
