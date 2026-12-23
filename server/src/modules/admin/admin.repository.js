// SQL for the Platform Admin console. The admin sees tenant metadata only (FR-PLT-05).
import { query } from '../../db/pool.js';
import { PLAN_COLUMNS } from '../plans/plans.service.js';

export async function tenantStats() {
  const { rows } = await query(`SELECT status, count(*)::int AS n FROM tenants GROUP BY status`);
  const stats = { total: 0, active: 0, pending: 0, suspended: 0 };
  for (const r of rows) {
    stats[r.status] = r.n;
    stats.total += r.n;
  }
  return stats;
}

const TENANT_SELECT = `
  SELECT t.id, t.business_name, t.abn, t.status, t.suspended_reason, t.created_at, t.may_invite_subs, ${PLAN_COLUMNS},
         inv.id AS invited_by_id, inv.business_name AS invited_by_name,
         o.full_name AS owner_name, o.email AS owner_email, o.phone AS owner_phone, o.id AS owner_id,
         (SELECT count(*)::int FROM memberships m WHERE m.tenant_id = t.id AND m.status = 'active') AS user_count,
         COALESCE((SELECT json_agg(json_build_object('id', tc.id, 'name', tc.name) ORDER BY tc.sort_order, tc.name)
                     FROM tenant_trades tt JOIN trade_categories tc ON tc.id = tt.trade_category_id
                    WHERE tt.tenant_id = t.id), '[]') AS trades
    FROM tenants t
    LEFT JOIN plans pl ON pl.id = t.plan_id
    LEFT JOIN tenants inv ON inv.id = t.invited_by_tenant_id
    LEFT JOIN LATERAL (
      SELECT u.id, u.full_name, u.email, u.phone FROM memberships m JOIN users u ON u.id = m.user_id
       WHERE m.tenant_id = t.id AND m.role = 'owner' ORDER BY m.created_at LIMIT 1
    ) o ON true`;

export async function listTenants({ q, status }) {
  const params = [];
  const where = [];
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where.push(`lower(t.business_name) LIKE $${params.length}`);
  }
  if (status) {
    params.push(status);
    where.push(`t.status = $${params.length}`);
  }
  const { rows } = await query(
    `${TENANT_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY t.created_at DESC LIMIT 200`,
    params,
  );
  return rows;
}

export async function findTenant(id) {
  const { rows } = await query(`${TENANT_SELECT} WHERE t.id = $1`, [id]);
  return rows[0] || null;
}

export const setMayInvite = (db, id, allowed) => db.query('UPDATE tenants SET may_invite_subs = $2 WHERE id = $1', [id, allowed]);

export async function setTenantStatus(id, status, reason = null, db = { query }) {
  const { rowCount } = await db.query(
    `UPDATE tenants SET status = $2, suspended_reason = $3 WHERE id = $1`,
    [id, status, reason],
  );
  return rowCount > 0;
}

export async function findUserBasics(userId) {
  const { rows } = await query(`SELECT id, full_name, email FROM users WHERE id = $1`, [userId]);
  return rows[0] || null;
}

export async function listTrades() {
  const { rows } = await query(
    `SELECT tc.id, tc.name, tc.status, tc.sort_order,
            (SELECT count(*)::int FROM tenant_trades tt WHERE tt.trade_category_id = tc.id) AS tenant_count
       FROM trade_categories tc ORDER BY tc.status, tc.sort_order, tc.name`,
  );
  return rows;
}

export async function listInvitationTemplates() {
  const { rows } = await query(
    `SELECT role_key, role_name, intro_line, body, updated_at FROM invitation_templates
      ORDER BY array_position(ARRAY['owner','office_admin','supervisor','employee','client','invited_subcontractor'], role_key)`,
  );
  return rows;
}

export async function updateInvitationTemplate(db, roleKey, { introLine, body }, userId) {
  const { rows } = await db.query(
    `UPDATE invitation_templates SET intro_line = $2, body = $3, updated_by = $4 WHERE role_key = $1
     RETURNING id, role_key, role_name, intro_line, body, updated_at`,
    [roleKey, introLine, body, userId],
  );
  return rows[0] || null;
}
