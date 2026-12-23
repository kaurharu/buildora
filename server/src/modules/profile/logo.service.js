// The logo of a business: one per business, uploaded by the owner; a new one replaces the old one.
// The upload is the usual three calls, so the picture never passes through the API.
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';

export const LOGO_TYPES = ['image/png', 'image/jpeg']; // the two a PDF can hold

export async function logoOf(tenantId, db = { query }) {
  const { rows: [r] } = await db.query(
    'SELECT f.id, f.storage_path AS path FROM tenants t JOIN files f ON f.id = t.logo_file_id AND f.deleted_at IS NULL WHERE t.id = $1', [tenantId]);
  return r ?? null;
}

// Without storage the app still works, just without the logo
export async function get(auth) {
  const logo = await logoOf(auth.tenantId);
  if (!logo) return { logoId: null, url: null };
  try {
    return { logoId: logo.id, url: await storage.signedUrl(logo.path) };
  } catch (err) {
    console.error(`Logo: ${err.message}`);
    return { logoId: logo.id, url: null };
  }
}

async function removeFromStorage(path) {
  try {
    await storage.remove(path);
  } catch (err) {
    console.error(`Old logo was not removed: ${err.message}`);
  }
}

export async function start(auth, input) {
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'tenant', entityId: auth.tenantId, fileId, ext });
  await query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, category, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, $2, 'tenant', $2, 'photo', 'logo', $3, $4, $5, $6, $7)`,
    [fileId, auth.tenantId, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId]);
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
}

// Puts another file (or none) in place and returns the old one, so it can be cleaned up
async function replace(auth, fileId, summary) {
  const old = await withTransaction(async (db) => {
    await db.query('SELECT 1 FROM tenants WHERE id = $1 FOR UPDATE', [auth.tenantId]);
    const before = await logoOf(auth.tenantId, db);
    if ((before?.id ?? null) === fileId) return null; // nothing to do, for example confirmed twice
    if (fileId) await db.query(`UPDATE files SET status = 'ready' WHERE id = $1`, [fileId]);
    await db.query('UPDATE tenants SET logo_file_id = $2 WHERE id = $1', [auth.tenantId, fileId]);
    if (before) await db.query('UPDATE files SET deleted_at = now() WHERE id = $1', [before.id]);
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'user', entityId: auth.userId, summary });
    return before;
  });
  if (old) await removeFromStorage(old.path);
  return get(auth);
}

export async function confirm(auth, fileId) {
  const { rows: [file] } = await query(
    `SELECT storage_path FROM files WHERE tenant_id = $1 AND id = $2 AND entity_type = 'tenant' AND category = 'logo' AND uploaded_by = $3 AND deleted_at IS NULL`,
    [auth.tenantId, fileId, auth.userId]);
  if (!file) throw errors.notFound('File');
  const stored = await storage.info(file.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The logo has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || !LOGO_TYPES.includes(stored.contentType)) {
    await removeFromStorage(file.storage_path);
    throw businessRule('NOT_A_PICTURE', 'Choose a PNG or JPEG picture up to 10 MB.');
  }
  return replace(auth, fileId, 'Changed the business logo');
}

export const remove = (auth) => replace(auth, null, 'Removed the business logo');
