// /api/v1/person-documents (3.21): contracts, letters and certificates of one worker.
// The worker and the office see them. Without userId it is about the person who asks.
import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { query, withTransaction } from '../../db/pool.js';
import { AppError, businessRule, errors } from '../../lib/errors.js';
import { uuidParam } from '../../lib/ids.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, officeIds } from '../../lib/notify.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';
import { licenceFileSchema } from '../profile/profile.schemas.js';

const OFFICE = ['owner', 'office_admin'];
const router = Router();
router.use(authenticate, passwordGate, requireRole(...OFFICE, 'supervisor', 'employee'));

// The worker it is about. A worker can only ask about themselves; for anyone else the person does not exist.
async function findPerson(auth, userId) {
  const isOffice = OFFICE.includes(auth.role);
  const id = userId ?? auth.userId;
  if (!z.uuid().safeParse(id).success || (!isOffice && id !== auth.userId)) throw errors.notFound('Person');
  const { rows: [person] } = await query(
    `SELECT u.id, u.full_name AS "fullName" FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.role IN ('supervisor', 'employee')`, [auth.tenantId, id]);
  if (!person) throw errors.notFound('Person');
  return person;
}

async function list(auth, person) {
  const { rows } = await query(
    `SELECT d.id, d.title, d.category, d.created_at AS "createdAt", u.full_name AS "uploadedByName", d.uploaded_by = $3 AS "mine", f.storage_path
       FROM person_documents d JOIN files f ON f.id = d.file_id AND f.status = 'ready' AND f.deleted_at IS NULL JOIN users u ON u.id = d.uploaded_by
      WHERE d.tenant_id = $1 AND d.user_id = $2 ORDER BY d.created_at DESC LIMIT 200`, [auth.tenantId, person.id, auth.userId]);
  return {
    person,
    items: await Promise.all(rows.map(async ({ storage_path: path, mine, ...d }) => ({ ...d, canDelete: mine, url: await storage.signedUrl(path) }))),
  };
}

router.get('/', async (req, res) => res.json(await list(req.auth, await findPerson(req.auth, req.query.userId))));

const documentSchema = licenceFileSchema.extend({
  userId: z.uuid().optional(),
  title: z.string({ message: 'Give it a name' }).trim().min(2, 'Give it a name').max(120, 'Use 120 characters or fewer'),
  category: z.enum(['contract', 'letter', 'certificate', 'other'], 'Choose what it is'),
});
router.post('/', validateBody(documentSchema), async (req, res) => {
  const { auth, body } = req;
  const person = await findPerson(auth, body.userId);
  const ext = extensionFor(body.fileName, body.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const [id, fileId] = [randomUUID(), randomUUID()];
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'person', entityId: person.id, fileId, ext });
  await withTransaction(async (db) => {
    await db.query(
      `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
       VALUES ($1, $2, 'person', $3, 'document', $4, $5, $6, $7, $8)`,
      [fileId, auth.tenantId, person.id, path, body.fileName, body.mimeType, body.sizeBytes, auth.userId]);
    await db.query('INSERT INTO person_documents (id, tenant_id, user_id, file_id, title, category, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [id, auth.tenantId, person.id, fileId, body.title, body.category, auth.userId]);
  });
  const upload = await storage.createUploadUrl(path);
  res.status(201).json({ id, upload: { url: upload.url, contentType: body.mimeType } });
});

// Only the person who added a document can confirm or delete it
async function findOwn(db, auth, id, lock = '') {
  const { rows: [doc] } = await db.query(
    `SELECT d.id, d.user_id, d.title, d.category, d.file_id, d.uploaded_by, f.status, f.storage_path, u.full_name AS person_name
       FROM person_documents d JOIN files f ON f.id = d.file_id AND f.deleted_at IS NULL JOIN users u ON u.id = d.user_id
      WHERE d.tenant_id = $1 AND d.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!doc || (!OFFICE.includes(auth.role) && doc.user_id !== auth.userId)) throw errors.notFound('Document');
  if (doc.uploaded_by !== auth.userId) throw new AppError(403, 'FORBIDDEN', 'Only the person who added this document can delete it.');
  return doc;
}
const audit = (db, auth, doc, action, word) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action, entityType: 'person_document', entityId: doc.id,
  summary: `${word} the document ${doc.title} of ${doc.person_name}`, [action === 'delete' ? 'before' : 'after']: { title: doc.title, category: doc.category } });

const id = uuidParam('id', 'Document');
router.post('/:id/confirm', id, async (req, res) => {
  const { auth } = req;
  const first = await findOwn({ query }, auth, req.params.id);
  const stored = await storage.info(first.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The file has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES) {
    await storage.remove(first.storage_path);
    throw businessRule('FILE_TOO_LARGE', 'The file is larger than 10 MB.');
  }
  await withTransaction(async (db) => {
    const doc = await findOwn(db, auth, req.params.id, 'FOR UPDATE OF f');
    if (doc.status === 'ready') return; // confirmed twice
    await db.query(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [doc.file_id, stored.size]);
    const own = doc.user_id === auth.userId;
    await notify(db, {
      tenantId: auth.tenantId, userIds: own ? await officeIds(db, auth.tenantId, 'employees') : [doc.user_id], exceptUserId: auth.userId, kind: 'shared_document',
      title: own ? `${doc.person_name} added a document` : 'The office added a document for you', body: doc.title, link: own ? `/employees/${doc.user_id}` : '/my-documents',
    });
    await audit(db, auth, doc, 'create', 'Added');
  });
  res.json(await list(auth, await findPerson(auth, first.user_id)));
});

router.delete('/:id', id, async (req, res) => {
  const { auth } = req;
  const doc = await withTransaction(async (db) => {
    const found = await findOwn(db, auth, req.params.id, 'FOR UPDATE OF f');
    await db.query('UPDATE files SET deleted_at = now() WHERE id = $1', [found.file_id]);
    await audit(db, auth, found, 'delete', 'Deleted');
    return found;
  });
  await storage.remove(doc.storage_path).catch((err) => console.error(`A deleted document stayed in storage: ${err.message}`));
  res.json(await list(auth, await findPerson(auth, doc.user_id)));
});

export default router;
