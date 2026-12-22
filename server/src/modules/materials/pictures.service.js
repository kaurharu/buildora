// A material's picture (E3, CR-08): one per material; a new one replaces the old one.
// The upload is the usual three calls, so the picture never passes through the API.
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';
import { PICTURE_TYPES } from './materials.schemas.js';
import * as repo from './materials.repository.js';
import { get } from './materials.service.js';

const audit = (db, auth, id, summary) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'material', entityId: id, summary });

// The database is already correct by now, so a failed clean-up must not fail the request
async function removeFromStorage(path) {
  try {
    await storage.remove(path);
  } catch (err) {
    console.error(`Old material picture was not removed: ${err.message}`);
  }
}

export async function start(auth, id, input) {
  await get(auth, id); // 404 if it is not in this business
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'material', entityId: id, fileId, ext });
  await query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, $2, 'material', $3, 'photo', $4, $5, $6, $7, $8)`,
    [fileId, auth.tenantId, id, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId],
  );
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
}

export async function confirm(auth, id, fileId) {
  const { rows: [file] } = await query(
    `SELECT id, storage_path FROM files
      WHERE tenant_id = $1 AND id = $2 AND entity_type = 'material' AND entity_id = $3 AND uploaded_by = $4 AND deleted_at IS NULL`,
    [auth.tenantId, fileId, id, auth.userId],
  );
  if (!file) throw errors.notFound('File');
  const stored = await storage.info(file.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The picture has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || !PICTURE_TYPES.includes(stored.contentType)) {
    await removeFromStorage(file.storage_path);
    throw businessRule('NOT_A_PICTURE', 'Choose a JPEG, PNG or WebP picture up to 10 MB.');
  }

  const oldPath = await withTransaction(async (db) => {
    const material = await repo.lockMaterial(db, auth.tenantId, id);
    if (!material) throw errors.notFound('Material');
    if (material.picture_file_id === fileId) return null; // confirmed twice: nothing to do
    await db.query(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [fileId, stored.size]);
    await db.query('UPDATE materials SET picture_file_id = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, fileId]);
    if (material.picture_file_id) await db.query('UPDATE files SET deleted_at = now() WHERE id = $1', [material.picture_file_id]);
    await audit(db, auth, id, `${material.picture_file_id ? 'Changed' : 'Added'} the picture of ${material.name}`);
    return material.picture_path;
  });
  if (oldPath) await removeFromStorage(oldPath);
  return get(auth, id);
}

export async function remove(auth, id) {
  const oldPath = await withTransaction(async (db) => {
    const material = await repo.lockMaterial(db, auth.tenantId, id);
    if (!material) throw errors.notFound('Material');
    if (!material.picture_file_id) return null;
    await db.query('UPDATE materials SET picture_file_id = NULL WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id]);
    await db.query('UPDATE files SET deleted_at = now() WHERE id = $1', [material.picture_file_id]);
    await audit(db, auth, id, `Removed the picture of ${material.name}`);
    return material.picture_path;
  });
  if (oldPath) await removeFromStorage(oldPath);
  return get(auth, id);
}
