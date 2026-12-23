import { z } from 'zod';

const location = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(10_000_000),
}, 'Share your location to clock in');

const MAX_WAIT_S = 7 * 24 * 60 * 60;
// Sent by the app. requestId: the same tap always has the same one, so a second try counts once.
// secondsAgo: how long the tap waited on the phone for internet. A length of time, because a phone's clock can be wrong.
const sentLater = {
  requestId: z.uuid().nullable().default(null),
  secondsAgo: z.number().int().min(0).max(MAX_WAIT_S, 'This is more than 7 days old. Ask the office to add these hours.').default(0),
};

export const clockInSchema = z.object({ projectId: z.uuid('Choose a site'), location, ...sentLater });

export const breakMinutes = z.number({ message: 'Choose the break' }).int().min(0).max(240, 'A break is at most 4 hours');

export const clockOutSchema = z.object({
  breakMinutes,
  // Without a location the worker can still go home. The entry shows that it is not known.
  location: location.nullable().default(null),
  ...sentLater,
});

// A supervisor does it for a worker, and always says why
export const reason = z.string({ message: 'Say why, for example Phone was flat' }).trim()
  .min(3, 'Say why, for example Phone was flat').max(200, 'Use 200 characters or fewer');
export const moment = (message) => z.iso.datetime(message);

export const crewInSchema = z.object({ projectId: z.uuid(), userId: z.uuid('Choose a worker'), arrivedAt: moment('Enter the time they arrived'), reason });
export const crewOutSchema = z.object({ leftAt: moment('Enter the time they left'), breakMinutes, reason });
