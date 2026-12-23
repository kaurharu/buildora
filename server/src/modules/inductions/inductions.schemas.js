import { z } from 'zod';
import { signature } from '../toolboxTalks/toolboxTalks.schemas.js';

const version = z.int({ message: 'Refresh the page' }).min(0);
export const inductionSchema = z.object({
  points: z.array(z.string().trim().min(2, 'Write the rule, or remove it').max(500, 'Use 500 characters or fewer')).min(1, 'Add at least one rule').max(30, 'Use 30 rules or fewer'),
  emergency: z.string({ message: 'Say what to do in an emergency' }).trim().min(5, 'Say what to do in an emergency').max(1000, 'Use 1,000 characters or fewer'),
  validMonths: z.coerce.number().refine((v) => [3, 6, 12, 24].includes(v), 'Choose how long it counts'),
  version, // the one that was on the screen; 0 for a new one
  everyoneAgain: z.boolean().default(false),
});
export const signSchema = z.object({ version, signature });
