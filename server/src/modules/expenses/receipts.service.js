// Receipts of something a person paid for (F11, H8), with the usual three calls: start, send the file to storage, confirm.
// receiptsFor makes them for one kind of record: a worker's expense claim, a subcontractor's expense, or a defect with its photos (H7).
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { ALLOWED_TYPES, extensionFor, MAX_FILE_BYTES, storage, storagePath } from '../../lib/storage.js';

const MAX_RECEIPTS = 5;

export async function listReceipts(db, tenantId, entityType, id) {
  const { rows } = await db.query(
    `SELECT id, storage_path AS path, original_name AS name, mime_type AS type FROM files
      WHERE tenant_id = $1 AND entity_type = $2 AND entity_id = $3 AND status = 'ready' AND deleted_at IS NULL ORDER BY created_at, id`, [tenantId, entityType, id]);
  return rows;
}

// The same list with addresses to open them
export async function receiptViews(tenantId, entityType, id) {
  const receipts = await listReceipts({ query }, tenantId, entityType, id);
  const urls = await storage.signedUrls(receipts.map((r) => r.path));
  return receipts.map((r) => ({ id: r.id, name: r.name, isPdf: r.type === 'application/pdf', url: urls.get(r.path) ?? null }));
}

// Removes the rows; the caller removes the returned files from storage after the transaction
export async function deleteReceipts(db, tenantId, entityType, id) {
  const { rows } = await db.query('DELETE FROM files WHERE tenant_id = $1 AND entity_type = $2 AND entity_id = $3 RETURNING storage_path AS path', [tenantId, entityType, id]);
  return rows.map((f) => f.path);
}

// lockDraft(db, auth, id) stops everyone who may not change it now; get(auth, id) is the answer.
// shared: colleagues may remove each other's files.
export function receiptsFor({ entityType, lockDraft, get, audit, noun = 'receipt', shared = false }) {
  async function checkRoom(db, auth, id) {
    await lockDraft(db, auth, id);
    if ((await listReceipts(db, auth.tenantId, entityType, id)).length >= MAX_RECEIPTS) throw businessRule('TOO_MANY_RECEIPTS', `You can add up to ${MAX_RECEIPTS} ${noun}s.`);
  }

  async function findFile(db, auth, id, fileId) {
    const { rows: [file] } = await db.query(
      `SELECT storage_path AS path, status, original_name AS name FROM files
        WHERE tenant_id = $1 AND id = $2 AND entity_type = $4 AND entity_id = $3 AND ($6 OR uploaded_by = $5) AND deleted_at IS NULL`, [auth.tenantId, fileId, id, entityType, auth.userId, shared]);
    if (!file) throw errors.notFound('File');
    return file;
  }

  async function start(auth, id, input) {
    const ext = extensionFor(input.fileName, input.mimeType);
    if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
    const fileId = randomUUID();
    const path = storagePath({ tenantId: auth.tenantId, entityType, entityId: id, fileId, ext });
    await withTransaction(async (db) => {
      await checkRoom(db, auth, id);
      await db.query(
        `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
         VALUES ($1, $2, $9, $3, 'document', $4, $5, $6, $7, $8)`,
        [fileId, auth.tenantId, id, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId, entityType]);
    });
    const upload = await storage.createUploadUrl(path);
    return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
  }

  async function confirm(auth, id, fileId) {
    const file = await findFile({ query }, auth, id, fileId);
    if (file.status === 'ready') return get(auth, id); // confirmed twice
    const stored = await storage.info(file.path);
    if (!stored) throw businessRule('UPLOAD_MISSING', `The ${noun} has not arrived yet. Please try the upload again.`);
    if (stored.size > MAX_FILE_BYTES || !ALLOWED_TYPES[stored.contentType]) {
      await storage.remove(file.path);
      throw businessRule('WRONG_FILE', 'Choose a photo or a PDF up to 10 MB.');
    }
    await withTransaction(async (db) => {
      await checkRoom(db, auth, id);
      await db.query(`UPDATE files SET status = 'ready', size_bytes = $3, mime_type = $4 WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, fileId, stored.size, stored.contentType]);
      await audit(db, auth, { action: 'update', entityId: id, summary: `Added ${noun} ${file.name}` });
    });
    return get(auth, id);
  }

  async function remove(auth, id, fileId) {
    const { path } = await withTransaction(async (db) => {
      await lockDraft(db, auth, id);
      const file = await findFile(db, auth, id, fileId);
      await db.query('DELETE FROM files WHERE tenant_id = $1 AND id = $2', [auth.tenantId, fileId]);
      await audit(db, auth, { action: 'update', entityId: id, summary: `Removed ${noun} ${file.name}` });
      return file;
    });
    await storage.remove(path);
    return get(auth, id);
  }

  return { start, confirm, remove };
}
