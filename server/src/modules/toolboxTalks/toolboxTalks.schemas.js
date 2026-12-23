import { z } from 'zod';

const optional = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullish().transform((v) => v || null);

export const talkSchema = z.object({
  heldOn: z.iso.date('Choose the day of the talk'),
  topic: z.string({ message: 'Say what the talk is about' }).trim().min(2, 'Say what the talk is about').max(120, 'Use 120 characters or fewer'),
  notes: optional(4000),
});
export const newTalkSchema = talkSchema.extend({ projectId: z.uuid('Choose a project') });

// Only "M10 20L11 22..." with whole numbers gets through, so nothing else can hide in a signature
const PATH = /^(M\d{1,3} \d{1,3}(L\d{1,3} \d{1,3})+)+$/;
export const signature = z.string({ message: 'Sign in the box' }).max(20000, 'This signature is too long. Clear it and try again.').regex(PATH, 'Sign in the box');
export const attendeeSchema = z.object({
  userId: z.preprocess((v) => v || null, z.uuid('Choose a person').nullable()),
  name: optional(120),
  company: optional(120),
  signature,
}).refine((v) => v.userId || v.name?.length >= 2, { message: 'Write the full name', path: ['name'] });
