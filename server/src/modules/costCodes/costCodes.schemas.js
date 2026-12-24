import { z } from 'zod';

export const builtInSchema = z.object({ trade: z.string({ message: 'Choose a trade' }).max(120) });

export const costCodeSchema = z.object({
  code: z.string({ message: 'Enter a code' }).trim().toUpperCase()
    .regex(/^[0-9A-Z][0-9A-Z.-]{0,9}$/, 'Use up to 10 letters, numbers, dots or dashes, for example 03'),
  name: z.string({ message: 'Enter a name' }).trim().min(2, 'Enter a name, for example Frame').max(60, 'Use 60 characters or fewer'),
});
