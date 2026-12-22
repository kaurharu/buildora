import { z } from 'zod';

const location = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(10_000_000),
}, 'Share your location to clock in');

export const clockInSchema = z.object({ projectId: z.uuid('Choose a site'), location });

export const breakMinutes = z.number({ message: 'Choose the break' }).int().min(0).max(240, 'A break is at most 4 hours');

export const clockOutSchema = z.object({
  breakMinutes,
  // Without a location the worker can still go home. The entry shows that it is not known.
  location: location.nullable().default(null),
});

// A supervisor does it for a worker, and always says why
export const reason = z.string({ message: 'Say why, for example Phone was flat' }).trim()
  .min(3, 'Say why, for example Phone was flat').max(200, 'Use 200 characters or fewer');
export const moment = (message) => z.iso.datetime(message);

export const crewInSchema = z.object({ projectId: z.uuid(), userId: z.uuid('Choose a worker'), arrivedAt: moment('Enter the time they arrived'), reason });
export const crewOutSchema = z.object({ leftAt: moment('Enter the time they left'), breakMinutes, reason });
