// Staff of one tenant. Every function takes tenantId first (System Design 3.3).
import { query } from '../../db/pool.js';

export const STAFF_ROLES = ['owner', 'office_admin', 'supervisor', 'employee'];

const SELECT = `
  SELECT u.id, u.full_name, u.preferred_name, u.email, u.phone, u.must_change_password,
         m.role, m.employee_type, m.permissions, m.status, m.created_at,
         u.is_platform_admin
           OR EXISTS (SELECT 1 FROM memberships o WHERE o.user_id = m.user_id AND o.tenant_id <> m.tenant_id AND o.status = 'active')
           OR EXISTS (SELECT 1 FROM client_profiles c WHERE c.user_id = m.user_id AND c.tenant_id <> m.tenant_id AND c.link_code_hash IS NULL) AS is_shared
    FROM memberships m JOIN users u ON u.id = m.user_id`;

export async function listStaff(tenantId, { q, role, status }) {
  const params = [tenantId, STAFF_ROLES];
  const where = ['m.tenant_id = $1', 'm.role = ANY($2)'];
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where.push(`(lower(u.full_name) LIKE $${params.length} OR lower(u.email::text) LIKE $${params.length})`);
  }
  if (role) {
    params.push(role);
    where.push(`m.role = $${params.length}`);
  }
  if (status) {
    params.push(status);
    where.push(`m.status = $${params.length}`);
  }
  const { rows } = await query(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY m.status, u.full_name LIMIT 500`, params);
  return rows;
}

export async function findMember(tenantId, userId, roles = STAFF_ROLES) {
  const { rows } = await query(`${SELECT} WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.role = ANY($3)`, [tenantId, userId, roles]);
  return rows[0] || null;
}

export async function countActiveOwners(tenantId) {
  const { rows } = await query(
    `SELECT count(*)::int AS n FROM memberships WHERE tenant_id = $1 AND role = 'owner' AND status = 'active'`,
    [tenantId],
  );
  return rows[0].n;
}

export async function updateUserDetails(userId, { fullName, phone }) {
  await query(
    `UPDATE users SET full_name = COALESCE($2, full_name), phone = CASE WHEN $3::text IS NULL THEN phone ELSE NULLIF($3, '') END
      WHERE id = $1`,
    [userId, fullName ?? null, phone ?? null],
  );
}

export async function updateMembership(tenantId, userId, { role, employeeType, status, permissions }) {
  await query(
    `UPDATE memberships
        SET role = COALESCE($3, role),
            employee_type = CASE WHEN COALESCE($3, role) = 'employee' THEN COALESCE($4, employee_type, 'tfn') ELSE NULL END,
            status = COALESCE($5, status),
            permissions = COALESCE($6::text[], permissions)
      WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId, role ?? null, employeeType ?? null, status ?? null, permissions ?? null],
  );
}

// The sites of a supervisor, and on which of them the orders are open
export async function supervisorProjects(tenantId, userId) {
  const { rows } = await query(
    `SELECT p.id, p.name, pa.can_see_orders AS "canSeeOrders" FROM project_assignments pa JOIN projects p ON p.id = pa.project_id
      WHERE pa.tenant_id = $1 AND pa.user_id = $2 AND pa.role_on_project = 'supervisor' AND pa.status = 'active' ORDER BY p.name, p.id`, [tenantId, userId]);
  return rows;
}
