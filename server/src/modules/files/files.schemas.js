import { z } from 'zod';
import { ALLOWED_TYPES, MAX_FILE_BYTES } from '../../lib/storage.js';

const emptyToNull = (v) => (v === '' ? null : v);
const optionalText = (max) => z.string().trim().max(max).nullable().optional().transform((v) => (v ? v : null));

// Step 1 of an upload: describe the file, get an upload address back
export const startUploadSchema = z.object({
  fileName: z.string({ message: 'Choose a file' }).trim().min(1, 'Choose a file').max(200),
  mimeType: z.enum(Object.keys(ALLOWED_TYPES), { message: 'Only JPEG, PNG, WebP, HEIC photos and PDF files are allowed' }),
  sizeBytes: z.coerce.number().int().min(1, 'The file is empty').max(MAX_FILE_BYTES, 'The file is larger than 10 MB'),
  kind: z.enum(['photo', 'document']).default('photo'),
  stageId: z.preprocess(emptyToNull, z.uuid().nullable().optional()),
  caption: optionalText(500),
  category: optionalText(60),
  shareWithClient: z.boolean().optional().default(false),
});

export const updateFileSchema = z
  .object({
    caption: optionalText(500),
    category: optionalText(60),
    stageId: z.preprocess(emptyToNull, z.uuid().nullable().optional()),
    shareWithClient: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
