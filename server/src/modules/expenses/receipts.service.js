// Receipts of an expense claim (F11), with the usual three calls: start, send the file to storage, confirm
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { ALLOWED_TYPES, extensionFor, MAX_FILE_BYTES, storage, storagePath } from '../../lib/storage.js';
import { audit, get, listReceipts, lockDraft } from './claims.service.js';

const MAX_RECEIPTS = 5;

async function checkRoom(db, auth, id) {
  await lockDraft(db, auth, id);
  if ((await listReceipts(db, auth.tenantId, id)).length >= MAX_RECEIPTS) throw businessRule('TOO_MANY_RECEIPTS', `A claim can have up to ${MAX_RECEIPTS} receipts.`);
}

async function findFile(db, auth, id, fileId) {
  const { rows: [file] } = await db.query(
    `SELECT storage_path AS path, status, original_name AS name FROM files
      WHERE tenant_id = $1 AND id = $2 AND entity_type = 'expense_claim' AND entity_id = $3 AND uploaded_by = $4 AND deleted_at IS NULL`, [auth.tenantId, fileId, id, auth.userId]);
  if (!file) throw errors.notFound('File');
  return file;
}

export async function start(auth, id, input) {
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'expense_claim', entityId: id, fileId, ext });
  await withTransaction(async (db) => {
    await checkRoom(db, auth, id);
    await db.query(
      `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
       VALUES ($1, $2, 'expense_claim', $3, 'document', $4, $5, $6, $7, $8)`,
      [fileId, auth.tenantId, id, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId]);
  });
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
}

export async function confirm(auth, id, fileId) {
  const file = await findFile({ query }, auth, id, fileId);
  if (file.status === 'ready') return get(auth, id); // confirmed twice
  const stored = await storage.info(file.path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The receipt has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || !ALLOWED_TYPES[stored.contentType]) {
    await storage.remove(file.path);
    throw businessRule('WRONG_FILE', 'Choose a photo or a PDF up to 10 MB.');
  }
  await withTransaction(async (db) => {
    await checkRoom(db, auth, id);
    await db.query(`UPDATE files SET status = 'ready', size_bytes = $3, mime_type = $4 WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, fileId, stored.size, stored.contentType]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Added receipt ${file.name}` });
  });
  return get(auth, id);
}

export async function remove(auth, id, fileId) {
  const { path } = await withTransaction(async (db) => {
    await lockDraft(db, auth, id);
    const file = await findFile(db, auth, id, fileId);
    await db.query('DELETE FROM files WHERE tenant_id = $1 AND id = $2', [auth.tenantId, fileId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Removed receipt ${file.name}` });
    return file;
  });
  await storage.remove(path);
  return get(auth, id);
}
