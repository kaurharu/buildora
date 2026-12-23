import { z } from 'zod';

export const sendSchema = z.object({
  body: z.string({ message: 'Write a message' }).trim().min(1, 'Write a message').max(2000, 'Use 2,000 characters or fewer'),
  kind: z.enum(['message', 'note']).default('message'),
});
export const readSchema = z.object({ lastId: z.string().regex(/^\d{1,18}$/) });
