import { z } from 'zod';
import { breakMinutes, moment, reason } from './timeEntries.schemas.js';

const week = z.iso.date('Choose a week');
export const approveSchema = z.object({ week, minutes: z.number().int() });
export const undoSchema = z.object({ week });
export const removeSchema = z.object({ reason });
export const visitSchema = z.object({
  projectId: z.uuid('Choose a project'),
  clockedInAt: moment('Enter the day and start time'),
  clockedOutAt: moment('Enter the end time'),
  breakMinutes,
  reason,
});
