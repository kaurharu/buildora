// SQL for file records. tenantId always comes from the token (DS-01).
import { query } from '../../db/pool.js';

const FILE_COLUMNS = `
  f.id, f.tenant_id, f.entity_type, f.entity_id, f.project_id, f.stage_id, f.kind, f.category, f.caption,
  f.storage_path, f.original_name, f.mime_type, f.size_bytes, f.share_with_client, f.status,
  f.uploaded_by, f.created_at, u.full_name AS uploaded_by_name, s.name AS stage_name`;
const FROM = `FROM files f JOIN users u ON u.id = f.uploaded_by LEFT JOIN stages s ON s.id = f.stage_id`;

export async function insertFile(db, f) {
  const { rows } = await db.query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, project_id, stage_id, kind, category, caption,
                        storage_path, original_name, mime_type, size_bytes, share_with_client, uploaded_by)
     VALUES ($1, $2, 'project', $3, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id`,
    [f.id, f.tenantId, f.projectId, f.stageId, f.kind, f.category, f.caption, f.storagePath,
      f.originalName, f.mimeType, f.sizeBytes, f.shareWithClient, f.uploadedBy],
  );
  return rows[0];
}

export async function findFile(tenantId, fileId) {
  const { rows } = await query(
    `SELECT ${FILE_COLUMNS} ${FROM} WHERE f.tenant_id = $1 AND f.id = $2 AND f.deleted_at IS NULL`,
    [tenantId, fileId],
  );
  return rows[0] || null;
}

export async function listProjectFiles(tenantId, projectId, { kind, stageId, clientView }) {
  const params = [tenantId, projectId];
  let where = `f.tenant_id = $1 AND f.project_id = $2 AND f.status = 'ready' AND f.deleted_at IS NULL`;
  if (kind) {
    params.push(kind);
    where += ` AND f.kind = $${params.length}`;
  }
  if (stageId) {
    params.push(stageId);
    where += ` AND f.stage_id = $${params.length}`;
  }
  if (clientView) where += ' AND f.share_with_client';
  const { rows } = await query(`SELECT ${FILE_COLUMNS} ${FROM} WHERE ${where} ORDER BY f.created_at DESC LIMIT 300`, params);
  return rows;
}

export async function stageBelongsToProject(tenantId, projectId, stageId) {
  const { rowCount } = await query(
    `SELECT 1 FROM stages WHERE tenant_id = $1 AND project_id = $2 AND id = $3`,
    [tenantId, projectId, stageId],
  );
  return rowCount > 0;
}
