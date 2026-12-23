// Trades on a project (CR-06). Every query filters by tenant_id.
import { query } from '../../db/pool.js';

const SELECT = `
  SELECT w.*, w.retention_pct::float8 AS retention_pct, tc.name AS trade, p.name AS project_name, p.status AS project_status,
         t.business_name AS sub_name, st.name AS stage_name, cc.code AS cost_code, cc.name AS cost_code_name
    FROM work_packages w
    JOIN projects p ON p.tenant_id = w.tenant_id AND p.id = w.project_id
    JOIN trade_categories tc ON tc.id = w.trade_category_id
    LEFT JOIN tenants t ON t.id = w.sub_tenant_id
    LEFT JOIN stages st ON st.tenant_id = w.tenant_id AND st.id = w.stage_id
    LEFT JOIN cost_codes cc ON cc.tenant_id = w.tenant_id AND cc.id = w.cost_code_id
   WHERE w.tenant_id = $1`;

export async function listForProject(tenantId, projectId) {
  const { rows } = await query(`${SELECT} AND w.project_id = $2 ORDER BY w.starts_on NULLS LAST, st.sort_order NULLS LAST, tc.sort_order, w.created_at, w.id`, [tenantId, projectId]);
  return rows;
}

export async function find(tenantId, id, db = { query }, { lock = false } = {}) {
  const { rows } = await db.query(`${SELECT} AND w.id = $2${lock ? ' FOR UPDATE OF w' : ''}`, [tenantId, id]);
  return rows[0] || null;
}

export async function lockProject(db, tenantId, projectId) {
  const { rows } = await db.query('SELECT name, status FROM projects WHERE tenant_id = $1 AND id = $2 FOR SHARE', [tenantId, projectId]);
  return rows[0] || null;
}

const exists = async (db, sql, params) => (await db.query(sql, params)).rowCount > 0;

// Something archived or expired may stay on a trade that already has it, but cannot be chosen again
export const tradeUsable = (db, id, current) =>
  exists(db, `SELECT 1 FROM trade_categories WHERE id = $1 AND (status = 'active' OR id = $2)`, [id, current]);
export const subUsable = (db, tenantId, id, current) =>
  exists(db, `SELECT 1 FROM tenant_subcontractors WHERE main_tenant_id = $1 AND sub_tenant_id = $2 AND (status = 'active' OR sub_tenant_id = $3) FOR SHARE`, [tenantId, id, current]);
export const stageUsable = (db, tenantId, projectId, id) =>
  exists(db, 'SELECT 1 FROM stages WHERE tenant_id = $1 AND project_id = $2 AND id = $3', [tenantId, projectId, id]);
export const costCodeUsable = (db, tenantId, id, current) =>
  exists(db, `SELECT 1 FROM cost_codes WHERE tenant_id = $1 AND id = $2 AND (status = 'active' OR id = $3)`, [tenantId, id, current]);

const values = (w) => [w.tradeId, w.subcontractorId, w.stageId, w.costCodeId, w.scope, w.startsOn, w.endsOn, w.agreedPrice, w.retentionPct, w.status];

export async function insert(db, auth, projectId, w) {
  const { rows } = await db.query(
    `INSERT INTO work_packages (tenant_id, project_id, created_by, trade_category_id, sub_tenant_id, stage_id, cost_code_id, scope, starts_on, ends_on,
                                agreed_price, retention_pct, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING id`,
    [auth.tenantId, projectId, auth.userId, ...values(w)],
  );
  return rows[0].id;
}

export const update = (db, tenantId, id, w) =>
  db.query(
    `UPDATE work_packages SET trade_category_id = $3, sub_tenant_id = $4, stage_id = $5, cost_code_id = $6, scope = $7, starts_on = $8, ends_on = $9,
            agreed_price = $10, retention_pct = $11, status = $12, reason = NULL, sent_at = NULL
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, ...values(w)],
  );

export const setCostCode = (db, tenantId, id, costCodeId) =>
  db.query('UPDATE work_packages SET cost_code_id = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, costCodeId]);

// The id was already checked and locked, by the main contractor's or the subcontractor's side.
// sent_at is kept in whole milliseconds, because that is what the browser sends back when a job is accepted.
export const setStatus = (db, id, { status, reason = null, userId }) =>
  db.query(
    `UPDATE work_packages SET status = $2, reason = $3,
            sent_at = CASE $2 WHEN 'sent' THEN date_trunc('milliseconds', clock_timestamp()) WHEN 'planned' THEN NULL ELSE sent_at END,
            sent_by = CASE WHEN $2 = 'sent' THEN $4 ELSE sent_by END,
            accepted_at = CASE WHEN $2 = 'accepted' THEN now() ELSE accepted_at END,
            accepted_by = CASE WHEN $2 = 'accepted' THEN $4 ELSE accepted_by END,
            completed_at = CASE $2 WHEN 'complete' THEN now() WHEN 'working' THEN NULL ELSE completed_at END
      WHERE id = $1`,
    [id, status, reason, userId],
  );

export const hasOpenClaim = (db, id) => exists(db, `SELECT 1 FROM progress_claims WHERE work_package_id = $1 AND status = 'submitted'`, [id]);

// active: still on our list and able to sign in
export async function findSub(db, tenantId, subId) {
  const { rows } = await db.query(
    `SELECT ts.status, t.status AS account_status, t.business_name FROM tenant_subcontractors ts JOIN tenants t ON t.id = ts.sub_tenant_id
      WHERE ts.main_tenant_id = $1 AND ts.sub_tenant_id = $2 FOR SHARE OF ts`,
    [tenantId, subId],
  );
  return rows[0];
}

// ---- The subcontractor's side ----
// $1 is the subcontractor's own tenant, and only jobs that were really sent are found. Private things of the main
// contractor (cost code, budget, other trades) are never selected here.
const JOB = `
  SELECT w.id, w.tenant_id, w.project_id, w.status, w.reason, w.scope, w.starts_on, w.ends_on, w.agreed_price, w.retention_pct::float8 AS retention_pct,
         w.sent_at, w.accepted_at, w.completed_at, tc.name AS trade, st.name AS stage_name, m.business_name AS main_name,
         p.name AS project_name, p.status AS project_status, p.street, p.suburb, rtrim(p.state) AS state, p.postcode,
         u.full_name AS contact_name, u.email AS contact_email
    FROM work_packages w
    JOIN projects p ON p.tenant_id = w.tenant_id AND p.id = w.project_id
    JOIN tenants m ON m.id = w.tenant_id
    JOIN trade_categories tc ON tc.id = w.trade_category_id
    LEFT JOIN stages st ON st.tenant_id = w.tenant_id AND st.id = w.stage_id
    LEFT JOIN users u ON u.id = w.sent_by
   WHERE w.sub_tenant_id = $1 AND w.status IN ('sent', 'accepted', 'working', 'complete', 'declined', 'cancelled')`;

export async function listJobs(subTenantId, statuses, { limit, offset }) {
  const { rows } = await query(`${JOB} AND w.status = ANY($2) ORDER BY w.sent_at DESC, w.id LIMIT $3 OFFSET $4`, [subTenantId, statuses, limit + 1, offset]);
  return rows;
}

export async function findJob(subTenantId, id, db = { query }, { lock = false } = {}) {
  const { rows } = await db.query(`${JOB} AND w.id = $2${lock ? ' FOR UPDATE OF w' : ''}`, [subTenantId, id]);
  return rows[0] || null;
}

export const remove = (db, tenantId, id) => db.query('DELETE FROM work_packages WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
