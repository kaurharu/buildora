// The contractor directory (CT-06) and one tenant's subcontractors (CT-09).
// The directory is the one place that reads other tenants, so it selects the public profile only:
// the average rating without who gave it, and never an email, phone, address, ABN or anything from inside the business.
import { query } from '../../db/pool.js';

const PUBLIC_PROFILE = `t.id, t.business_name, t.suburb, t.state,
  COALESCE((SELECT json_agg(tc.name ORDER BY tc.sort_order, tc.name)
              FROM tenant_trades tt JOIN trade_categories tc ON tc.id = tt.trade_category_id
             WHERE tt.tenant_id = t.id), '[]') AS trades,
  (SELECT count(*)::int FROM ratings r WHERE r.sub_tenant_id = t.id) AS rating_count,
  (SELECT round(avg((r.quality + r.timeliness + r.communication) / 3.0), 1)::float8 FROM ratings r WHERE r.sub_tenant_id = t.id) AS rating`;

// Escape % and _ so they are searched as normal characters
const contains = (q) => `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export async function listDirectory(tenantId, { q, tradeId, limit, offset }) {
  const params = [tenantId];
  let where = `t.status = 'active' AND t.id <> $1`;
  if (q) {
    params.push(contains(q));
    where += ` AND lower(concat_ws(' ', t.business_name, t.suburb, t.state)) LIKE $${params.length}`;
  }
  if (tradeId) {
    params.push(tradeId);
    where += ` AND EXISTS (SELECT 1 FROM tenant_trades x WHERE x.tenant_id = t.id AND x.trade_category_id = $${params.length})`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(
    `SELECT ${PUBLIC_PROFILE}, ts.status AS list_status
       FROM tenants t
       LEFT JOIN tenant_subcontractors ts ON ts.main_tenant_id = $1 AND ts.sub_tenant_id = t.id
      WHERE ${where}
      ORDER BY lower(t.business_name), t.id LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return rows;
}

// Every trade in use, with how many other active contractors do it
export async function countByTrade(tenantId) {
  const { rows } = await query(
    `SELECT tc.id, tc.name, count(t.id)::int AS count
       FROM trade_categories tc
       LEFT JOIN tenant_trades tt ON tt.trade_category_id = tc.id
       LEFT JOIN tenants t ON t.id = tt.tenant_id AND t.status = 'active' AND t.id <> $1
      GROUP BY tc.id
     HAVING tc.status = 'active' OR count(t.id) > 0
      ORDER BY tc.sort_order, tc.name`,
    [tenantId],
  );
  return rows;
}

export async function findInDirectory(tenantId, id) {
  const { rows } = await query(`SELECT ${PUBLIC_PROFILE} FROM tenants t WHERE t.id = $2 AND t.id <> $1 AND t.status = 'active'`, [tenantId, id]);
  return rows[0] || null;
}

export async function isInDirectory(db, tenantId, contractorId) {
  const { rowCount } = await db.query(`SELECT 1 FROM tenants WHERE id = $2 AND id <> $1 AND status = 'active'`, [tenantId, contractorId]);
  return rowCount > 0;
}

const SUBCONTRACTOR = `
  SELECT ${PUBLIC_PROFILE}, t.status AS account_status, ts.status, ts.expired_reason, ts.notes, ts.created_at
    FROM tenant_subcontractors ts JOIN tenants t ON t.id = ts.sub_tenant_id
   WHERE ts.main_tenant_id = $1`;

export async function listSubcontractors(tenantId, { q, status, limit, offset }) {
  const params = [tenantId, status];
  let where = 'AND ts.status = $2';
  if (q) {
    params.push(contains(q));
    where += ` AND (lower(concat_ws(' ', t.business_name, t.suburb, t.state)) LIKE $3
      OR EXISTS (SELECT 1 FROM tenant_trades x JOIN trade_categories xc ON xc.id = x.trade_category_id WHERE x.tenant_id = t.id AND lower(xc.name) LIKE $3))`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(`${SUBCONTRACTOR} ${where} ORDER BY lower(t.business_name), t.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findSubcontractor(tenantId, id, db = { query }, { lock = false } = {}) {
  const { rows } = await db.query(`${SUBCONTRACTOR} AND ts.sub_tenant_id = $2${lock ? ' FOR UPDATE OF ts' : ''}`, [tenantId, id]);
  return rows[0] || null;
}

// false when the contractor is already on the list
export async function insertSubcontractor(db, tenantId, userId, contractorId) {
  const { rowCount } = await db.query(
    `INSERT INTO tenant_subcontractors (main_tenant_id, sub_tenant_id, created_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [tenantId, contractorId, userId],
  );
  return rowCount > 0;
}

export const setNotes = (db, tenantId, id, notes) =>
  db.query('UPDATE tenant_subcontractors SET notes = $3 WHERE main_tenant_id = $1 AND sub_tenant_id = $2', [tenantId, id, notes]);

export const setStatus = (db, tenantId, id, status, reason = null) =>
  db.query('UPDATE tenant_subcontractors SET status = $3, expired_reason = $4 WHERE main_tenant_id = $1 AND sub_tenant_id = $2', [tenantId, id, status, reason]);
