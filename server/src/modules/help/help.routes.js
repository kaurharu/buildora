// The user manual: everybody who is signed in reads it, the Platform Admin uploads it.
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { storage, MAX_FILE_BYTES } from '../../lib/storage.js';

const pathOf = (id) => `help/${id}.pdf`;
const audit = (db, auth, action, entityId, summary) =>
  recordAudit(db, { tenantId: null, actorUserId: auth.userId, action, entityType: 'help_manual', entityId, summary });

async function clean(id) {
  try {
    await storage.remove(pathOf(id));
  } catch (err) {
    console.error(`Old manual was not removed: ${err.message}`);
  }
}

async function get() {
  const { rows: [m] } = await query('SELECT file_id, file_name AS "fileName", size_bytes AS "sizeBytes", uploaded_at AS "uploadedAt" FROM help_manual');
  if (!m) return { manual: null };
  const { file_id: id, ...manual } = m;
  try {
    return { manual: { ...manual, url: await storage.signedUrl(pathOf(id)) } };
  } catch (err) {
    console.error(`Manual: ${err.message}`);
    return { manual: { ...manual, url: null } };
  }
}

const router = Router();
router.use(authenticate, passwordGate);
router.get('/manual', async (req, res) => res.json(await get()));

const admin = requireRole('platform_admin');
const name = z.string().trim().min(1).max(255).refine((v) => /\.pdf$/i.test(v), 'Choose a PDF');
const startSchema = z.object({
  fileName: name,
  mimeType: z.literal('application/pdf', { message: 'Choose a PDF' }),
  sizeBytes: z.coerce.number().int().min(1, 'The file is empty').max(MAX_FILE_BYTES, 'The file is larger than 10 MB'),
});

router.post('/manual', admin, validateBody(startSchema), async (req, res) => {
  const fileId = randomUUID();
  const upload = await storage.createUploadUrl(pathOf(fileId));
  res.status(201).json({ fileId, upload: { url: upload.url, contentType: 'application/pdf' } });
});

router.post('/manual/:fileId/confirm', admin, uuidParam('fileId', 'File'), validateBody(z.object({ fileName: name })), async (req, res) => {
  const { fileId } = req.params;
  const stored = await storage.info(pathOf(fileId));
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The manual has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || stored.contentType !== 'application/pdf') {
    await clean(fileId);
    throw businessRule('NOT_A_PDF', 'Choose a PDF up to 10 MB.');
  }
  const old = await withTransaction(async (db) => {
    const { rows: [before] } = await db.query('SELECT file_id FROM help_manual FOR UPDATE');
    await db.query(
      `INSERT INTO help_manual (file_id, file_name, size_bytes, uploaded_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (only_one) DO UPDATE SET file_id = EXCLUDED.file_id, file_name = EXCLUDED.file_name, size_bytes = EXCLUDED.size_bytes, uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()`,
      [fileId, req.body.fileName, stored.size, req.auth.userId]);
    await audit(db, req.auth, before ? 'update' : 'create', fileId, `Uploaded the user manual ${req.body.fileName}`);
    return before?.file_id;
  });
  if (old && old !== fileId) await clean(old);
  res.json(await get());
});

router.delete('/manual', admin, async (req, res) => {
  const old = await withTransaction(async (db) => {
    const { rows: [m] } = await db.query('DELETE FROM help_manual RETURNING file_id');
    if (m) await audit(db, req.auth, 'delete', m.file_id, 'Removed the user manual');
    return m?.file_id;
  });
  if (old) await clean(old);
  res.json({ manual: null });
});

export default router;
