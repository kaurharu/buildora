import { z } from 'zod';
import { price } from '../materials/materials.schemas.js';
import { STATES } from '../projects/projects.schemas.js';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const optionalText = (max) => z.preprocess(emptyToNull, z.string().trim().max(max, `Use ${max} characters or fewer`).nullable()).transform((v) => v || null);

// sentAt: the version of the quote the client had on screen
const sentAt = z.iso.datetime('Open the quote again');
export const acceptSchema = z.object({ sentAt });
export const declineSchema = z.object({ sentAt, reason: optionalText(1000) });

export const quoteSchema = z.object({
  clientId: z.uuid('Choose a client'),
  // For a project that exists: its address, and its dates unless ownDates, always win over the ones sent here
  forProjectId: z.preprocess(emptyToNull, z.uuid('Choose a project').nullable()),
  ownDates: z.boolean().default(false),
  replacesBudget: z.boolean().default(false),
  title: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name, for example 12 Wattle St extension').max(120, 'Use 120 characters or fewer'),
  street: optionalText(200),
  suburb: optionalText(80),
  state: z.preprocess(emptyToNull, z.enum(STATES, { message: 'Choose a state or territory' }).nullable()),
  postcode: z.preprocess(emptyToNull, z.string().trim().regex(/^\d{4}$/, 'Postcode must have 4 digits').nullable()),
  startDate: z.iso.date('Choose a start date'),
  targetEndDate: z.iso.date('Choose a target end date'),
  validUntil: z.iso.date('Choose the last day to accept'),
  notes: optionalText(2000),
  stageTemplateId: z.preprocess(emptyToNull, z.uuid('Choose a stage list').nullable()),
  specTemplateId: z.preprocess(emptyToNull, z.uuid('Choose a specification').nullable()),
  markupPct: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : v),
    z.coerce.number({ message: 'Enter a percentage from 0 to 200' }).min(0, 'Enter a percentage from 0 to 200').max(200, 'Enter a percentage from 0 to 200')
      .refine((v) => Number(v.toFixed(1)) === v, 'Use one decimal at most, for example 12.5'),
  ),
  lines: z.array(z.object({
    description: z.string({ message: 'Describe the work' }).trim().min(2, 'Describe the work').max(200, 'Use 200 characters or fewer'),
    costCodeId: z.preprocess(emptyToNull, z.uuid('Choose a cost code').nullable()),
    costAmount: price.refine((v) => v !== null && Number(v) > 0, 'Enter your cost, for example 38000'),
  }), { message: 'Add at least one line' }).min(1, 'Add at least one line').max(100, 'A quote can have up to 100 lines'),
}).refine((q) => q.targetEndDate >= q.startDate, { path: ['targetEndDate'], message: 'The target end date must be on or after the start date' });
