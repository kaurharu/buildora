// SQL for login and sessions. Parameterised queries only.
import { query } from '../../db/pool.js';

// The projects whose orders the employer opened for a supervisor
const ORDER_PROJECTS = `ARRAY(SELECT pa.project_id FROM project_assignments pa WHERE pa.tenant_id = m.tenant_id AND pa.user_id = m.user_id
  AND pa.role_on_project = 'supervisor' AND pa.status = 'active' AND pa.can_see_orders)`;

export async function findUserByEmail(email) {
  const { rows } = await query(
    `SELECT id, email, password_hash, full_name, preferred_name, avatar_id, is_platform_admin, must_change_password,
            temp_password_expires_at, failed_logins, locked_until, token_version, status
       FROM users WHERE email = $1`,
    [email],
  );
  return rows[0] || null;
}

// Active-or-not memberships of a user, with the tenant's status and name
export async function findMemberships(userId) {
  const { rows } = await query(
    `SELECT m.tenant_id, m.role, m.employee_type, m.status, m.permissions, ${ORDER_PROJECTS} AS order_project_ids, t.status AS tenant_status, t.business_name, t.logo_file_id
       FROM memberships m JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1
      ORDER BY m.created_at`,
    [userId],
  );
  return rows;
}

// The businesses this login is a client of. isPending: the person still has to type the starting password from the invitation.
export async function findClientLinks(userId) {
  const { rows } = await query(
    `SELECT c.id, c.tenant_id, 'client' AS role, c.status, c.link_code_hash IS NOT NULL AS is_pending, t.status AS tenant_status, t.business_name, t.logo_file_id
       FROM client_profiles c JOIN tenants t ON t.id = c.tenant_id
      WHERE c.user_id = $1
      ORDER BY c.created_at`,
    [userId],
  );
  return rows;
}

// FR-AUTH-05: 5 failures in a row lock the email for 15 minutes
export async function recordFailedLogin(userId) {
  await query(
    `UPDATE users
        SET failed_logins = failed_logins + 1,
            locked_until = CASE WHEN failed_logins + 1 >= 5 THEN now() + interval '15 minutes' ELSE locked_until END
      WHERE id = $1`,
    [userId],
  );
}

export async function recordSuccessfulLogin(userId) {
  await query(`UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1`, [userId]);
}

// The role in the token decides which door is checked: the clients of the business, or its team
export async function findSessionState(userId, tenantId, role) {
  const door = role === 'client'
    ? `LEFT JOIN (SELECT user_id, tenant_id, 'client' AS role, CASE WHEN link_code_hash IS NULL THEN status ELSE 'pending' END AS status, NULL::text[] AS permissions FROM client_profiles) m`
    : 'LEFT JOIN memberships m';
  const { rows } = await query(
    `SELECT u.status AS user_status, u.token_version, u.is_platform_admin, u.must_change_password,
            m.role AS membership_role, m.status AS membership_status, t.status AS tenant_status, m.permissions,
            CASE WHEN m.role = 'supervisor' THEN ${ORDER_PROJECTS} END AS order_project_ids
       FROM users u
       ${door} ON m.user_id = u.id AND m.tenant_id = $2
       LEFT JOIN tenants t ON t.id = m.tenant_id
      WHERE u.id = $1`,
    [userId, tenantId],
  );
  return rows[0] || null;
}

export async function findUserById(userId) {
  const { rows } = await query(
    `SELECT id, email, password_hash, full_name, preferred_name, avatar_id, token_version, must_change_password
       FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0] || null;
}

// Sets a new password, ends every older session (token_version + 1) and returns the new version
export async function updatePassword(userId, passwordHash) {
  const { rows } = await query(
    `UPDATE users
        SET password_hash = $2, must_change_password = false, temp_password_expires_at = NULL,
            token_version = token_version + 1
      WHERE id = $1
      RETURNING token_version`,
    [userId, passwordHash],
  );
  return rows[0].token_version;
}

export async function findMembership(userId, tenantId, role) {
  if (role === 'client') return (await findClientLinks(userId)).find((c) => c.tenant_id === tenantId) || null;
  const { rows } = await query(
    `SELECT m.tenant_id, m.role, m.employee_type, m.permissions, ${ORDER_PROJECTS} AS order_project_ids, t.business_name, t.logo_file_id
       FROM memberships m JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1 AND m.tenant_id = $2`,
    [userId, tenantId],
  );
  return rows[0] || null;
}
