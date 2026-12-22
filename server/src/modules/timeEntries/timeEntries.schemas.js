import { z } from 'zod';

const location = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(10_000_000),
}, 'Share your location to clock in');

export const clockInSchema = z.object({ projectId: z.uuid('Choose a site'), location });

export const clockOutSchema = z.object({
  breakMinutes: z.number({ message: 'Choose your break' }).int().min(0).max(240, 'A break is at most 4 hours'),
  // Without a location the worker can still go home. The entry shows that it is not known.
  location: location.nullable().default(null),
});
