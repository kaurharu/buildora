import { z } from 'zod';

export const KEYS = ['gst_rate', 'super_rate', 'no_abn_rate', 'no_abn_threshold'];

export const taxSettingSchema = z.object({
  key: z.enum(KEYS, 'Choose what changes'),
  value: z.string({ message: 'Enter the new value' }).trim().regex(/^\d{1,7}(\.\d{1,2})?$/, 'Enter a number, for example 12.5'),
  effectiveFrom: z.iso.date('Choose the first day of the new value'),
}).refine((v) => v.key === 'no_abn_threshold' || Number(v.value) < 100, { path: ['value'], message: 'A rate must be below 100%' });
