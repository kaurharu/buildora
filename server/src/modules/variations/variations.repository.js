// Variations of one tenant (1.13). The owner and Office Admin see all; a client sees those of their own projects.
import { query } from '../../db/pool.js';

const SELECT = `
  SELECT v.*, v.markup_pct::float8 AS markup_pct, v.gst_rate::float8 AS gst_rate, g.gst, v.price_amount + g.gst AS total,
         p.name AS project_name, p.status AS project_status, p.target_end_date, b.business_name,
         u.full_name AS created_by_name, m.role = 'client' AS from_client, d.full_name AS decided_by_name, c.code, c.name AS code_name
    FROM variations v
    JOIN projects p ON p.tenant_id = v.tenant_id AND p.id = v.project_id
    JOIN tenants b ON b.id = v.tenant_id
    JOIN users u ON u.id = v.created_by
    LEFT JOIN users d ON d.id = v.decided_by
    LEFT JOIN memberships m ON m.tenant_id = v.tenant_id AND m.user_id = v.created_by
    LEFT JOIN cost_codes c ON c.tenant_id = v.tenant_id AND c.id = v.cost_code_id
    CROSS JOIN LATERAL (SELECT round(v.price_amount * v.gst_rate / 100, 2) AS gst) g`;

function scope(auth, params) {
  if (auth.role !== 'client') return '';
  params.push(auth.userId);
  return ` AND EXISTS (SELECT 1 FROM project_assignments pa
                        WHERE pa.project_id = v.project_id AND pa.user_id = $${params.length} AND pa.status IN ('active', 'archived'))`;
}

export async function listVariations(auth, { status, limit, offset }) {
  const params = [auth.tenantId];
  let where = `v.tenant_id = $1${scope(auth, params)}`;
  if (status) {
    params.push(status);
    where += ` AND v.status = $${params.length}`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY v.variation_number DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findVariation(auth, id, db = { query }) {
  const params = [auth.tenantId, id];
  const { rows } = await db.query(`${SELECT} WHERE v.tenant_id = $1 AND v.id = $2${scope(auth, params)}`, params);
  return rows[0] || null;
}

export async function lockVariation(db, auth, id) {
  await db.query('SELECT 1 FROM variations WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, id]);
  return findVariation(auth, id, db);
}

// Locks the business's counter until we commit, so two requests can never get the same number
export async function nextNumber(db, tenantId) {
  const { rows } = await db.query('UPDATE tenants SET last_variation_number = last_variation_number + 1 WHERE id = $1 RETURNING last_variation_number', [tenantId]);
  return rows[0].last_variation_number;
}

export async function insertVariation(db, auth, number, v) {
  const { rows } = await db.query(
    `INSERT INTO variations (tenant_id, created_by, variation_number, project_id, title, description)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [auth.tenantId, auth.userId, number, v.projectId, v.title, v.description],
  );
  return rows[0].id;
}

export async function setPrice(db, tenantId, id, v, gstRate) {
  await db.query(
    `UPDATE variations SET status = 'priced', priced_at = now(), cost_amount = $3, markup_pct = $4, extra_days = $5, cost_code_id = $6, reply = $7, gst_rate = $8
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, v.costAmount, v.markupPct, v.extraDays, v.costCodeId, v.reply, gstRate],
  );
}

// Adds to whatever the date is now, so two approved changes both count
export async function moveEndDate(db, tenantId, projectId, days) {
  const { rows } = await db.query(
    'UPDATE projects SET target_end_date = target_end_date + $3::int WHERE tenant_id = $1 AND id = $2 RETURNING target_end_date', [tenantId, projectId, days]);
  return rows[0].target_end_date;
}

export async function setDecision(db, auth, id, { status, reason, newEndDate }) {
  await db.query(
    `UPDATE variations SET status = $3, decision_reason = $4, new_end_date = $5, decided_by = $6, decided_at = now() WHERE tenant_id = $1 AND id = $2`,
    [auth.tenantId, id, status, reason, newEndDate, auth.userId],
  );
}

export async function isUsableCode(db, tenantId, id) {
  const { rowCount } = await db.query(`SELECT 1 FROM cost_codes WHERE tenant_id = $1 AND id = $2 AND status = 'active' FOR SHARE`, [tenantId, id]);
  return rowCount > 0;
}

export async function insertPhoto(auth, variationId, fileId, path, input) {
  await query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, $2, 'variation', $3, 'photo', $4, $5, $6, $7, $8)`,
    [fileId, auth.tenantId, variationId, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId],
  );
}

export async function findOwnPhoto(auth, variationId, fileId) {
  const { rows } = await query(
    `SELECT id, storage_path, status FROM files
      WHERE tenant_id = $1 AND id = $2 AND entity_type = 'variation' AND entity_id = $3 AND uploaded_by = $4 AND deleted_at IS NULL`,
    [auth.tenantId, fileId, variationId, auth.userId],
  );
  return rows[0] || null;
}

export async function markPhotoReady(db, tenantId, fileId, size) {
  await db.query(`UPDATE files SET status = 'ready', size_bytes = $3 WHERE tenant_id = $1 AND id = $2`, [tenantId, fileId, size]);
}

export async function listPhotos(tenantId, variationId, db = { query }) {
  const { rows } = await db.query(
    `SELECT id, storage_path, original_name FROM files
      WHERE tenant_id = $1 AND entity_type = 'variation' AND entity_id = $2 AND status = 'ready' AND deleted_at IS NULL
      ORDER BY created_at, id`,
    [tenantId, variationId],
  );
  return rows;
}
