import { z } from 'zod';

export const STATES = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
export const PROPERTY_TYPES = ['house', 'townhouse_duplex', 'apartment', 'extension_renovation', 'commercial', 'other'];
export const NCC_CLASSES = ['1a', '1b', '2', '3', '4', '5', '6', '7', '8', '9', '10a', '10b', '10c'];

const isoDate = (msg) => z.string({ message: msg }).regex(/^\d{4}-\d{2}-\d{2}$/, msg);
const optionalText = (max) =>
  z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));
const emptyToNull = (v) => (v === '' ? null : v);

const projectFields = {
  name: z.string({ message: 'Enter the project name' }).trim().min(2, 'Enter the project name').max(120),
  street: optionalText(200),
  suburb: optionalText(80),
  state: z.preprocess(emptyToNull, z.enum(STATES, { message: 'Choose a state or territory' }).nullable().optional()),
  postcode: z.preprocess(emptyToNull, z.string().trim().regex(/^\d{4}$/, 'Postcode must have 4 digits').nullable().optional()),
  propertyType: z.preprocess(emptyToNull, z.enum(PROPERTY_TYPES, { message: 'Choose a property type' }).nullable().optional()),
  nccClass: z.preprocess(emptyToNull, z.enum(NCC_CLASSES, { message: 'Choose an NCC class' }).nullable().optional()),
  startDate: isoDate('Choose a start date'),
  targetEndDate: isoDate('Choose a target end date'),
  notes: optionalText(2000),
  latitude: z.preprocess(emptyToNull, z.coerce.number().min(-90).max(90).nullable().optional()),
  longitude: z.preprocess(emptyToNull, z.coerce.number().min(-180).max(180).nullable().optional()),
  // Metres around the map pin where workers can clock in (F1)
  geofenceM: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number('50 to 1000 metres').int('Use whole metres').min(50, '50 to 1000 metres').max(1000, '50 to 1000 metres').optional()),
  crewNeeded: z.preprocess(emptyToNull, z.coerce.number().int().min(0, '0 to 999').max(999, '0 to 999').nullable().optional()),
};

// A map pin needs both numbers, or neither
const bothOrNeither = (v) => (v.latitude == null) === (v.longitude == null) || (v.latitude === undefined && v.longitude === undefined);
const pinMessage = { message: 'Set the location on the map', path: ['latitude'] };

const datesInOrder = (v) => !v.startDate || !v.targetEndDate || v.targetEndDate >= v.startDate;
const datesMessage = { message: 'The target end date must be on or after the start date', path: ['targetEndDate'] };

// A whole list of stages with their jobs, for example a built-in template after the builder changed it
const stageList = z.array(z.object({
  name: z.string().trim().min(1, 'Enter a stage name').max(80, 'A stage name can have 80 letters'),
  jobs: z.array(z.string().trim().min(1).max(160, 'A job can have 160 letters')).max(200, 'A stage can have 200 jobs'),
})).max(100, 'You can add 100 stages at a time');
export const importStagesSchema = z.object({ stages: stageList.min(1, 'Add a stage first') });

export const createProjectSchema = z
  .object({ ...projectFields, stages: stageList.optional(), clientId: z.preprocess(emptyToNull, z.uuid().nullable().optional()) })
  .refine(datesInOrder, datesMessage)
  .refine(bothOrNeither, pinMessage);

export const updateProjectSchema = z
  .object(Object.fromEntries(Object.entries(projectFields).map(([k, v]) => [k, v.optional()])))
  .refine(datesInOrder, datesMessage)
  .refine(bothOrNeither, pinMessage)
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');

export const assignSchema = z.object({ userId: z.uuid('Choose a person'), asClient: z.boolean().optional() });
export const seesOrdersSchema = z.object({ allowed: z.boolean() });
export const nameSchema = z.object({ name: z.string().trim().min(1, 'Enter a stage name').max(80) });
export const titleSchema = z.object({ title: z.string().trim().min(1, 'Enter a job').max(160) });
export const orderSchema = z.object({ ids: z.array(z.uuid()).min(1).max(500) });
