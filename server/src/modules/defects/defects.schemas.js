import { z } from 'zod';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const text = (max) => z.string().trim().max(max, `Use ${max} characters or fewer`).nullish().transform((v) => v || null);

export const defectSchema = z.object({
  title: z.string({ message: 'Say what is wrong' }).trim().min(2, 'Say what is wrong').max(120, 'Use 120 characters or fewer'),
  place: text(120),
  details: text(2000),
  dueOn: z.preprocess(emptyToNull, z.iso.date('Choose a date').nullable()),
  workPackageId: z.preprocess(emptyToNull, z.uuid('Choose who has to fix it').nullable()), // empty: our own team
});
export const noteSchema = z.object({ note: text(500) });
export const reopenSchema = z.object({ note: z.string({ message: 'Write what is still wrong' }).trim().min(3, 'Write what is still wrong').max(500, 'Use 500 characters or fewer') });
