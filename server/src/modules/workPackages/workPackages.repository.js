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
            agreed_price = $10, retention_pct = $11, status = $12
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, ...values(w)],
  );

export const remove = (db, tenantId, id) => db.query('DELETE FROM work_packages WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
