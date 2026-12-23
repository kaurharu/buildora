import { z } from 'zod';

export const WEATHER = ['sunny', 'cloudy', 'rain', 'storm', 'windy', 'hot', 'cold'];
const empty = (v) => (v === '' || v === undefined ? null : v);

export const entrySchema = z.object({
  day: z.iso.date('Choose the day'),
  weather: z.preprocess(empty, z.enum(WEATHER, { message: 'Choose the weather' }).nullable()),
  hoursLost: z.preprocess(empty, z.coerce.number('Enter hours, for example 1.5').min(0, 'Enter 0 to 24').max(24, 'Enter 0 to 24').multipleOf(0.5, 'Use whole or half hours').nullable()),
  notes: z.string({ message: 'Write or say what happened' }).trim().min(2, 'Write or say what happened').max(8000, 'Use 8,000 characters or fewer'),
});
export const newEntrySchema = entrySchema.extend({ projectId: z.uuid('Choose a project') });
