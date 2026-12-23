// SQL for login and sessions. Parameterised queries only.
import { query } from '../../db/pool.js';

export async function findUserByEmail(email) {
  const { rows } = await query(
    `SELECT id, email, password_hash, full_name, preferred_name, is_platform_admin, must_change_password,
            temp_password_expires_at, failed_logins, locked_until, token_version, status
       FROM users WHERE email = $1`,
    [email],
  );
  return rows[0] || null;
}

// Active-or-not memberships of a user, with the tenant's status and name
export async function findMemberships(userId) {
  const { rows } = await query(
    `SELECT m.tenant_id, m.role, m.employee_type, m.status, t.status AS tenant_status, t.business_name, t.logo_file_id
       FROM memberships m JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1
      ORDER BY m.created_at`,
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

export async function findSessionState(userId, tenantId) {
  const { rows } = await query(
    `SELECT u.status AS user_status, u.token_version, u.is_platform_admin, u.must_change_password,
            m.role AS membership_role, m.status AS membership_status, t.status AS tenant_status
       FROM users u
       LEFT JOIN memberships m ON m.user_id = u.id AND m.tenant_id = $2
       LEFT JOIN tenants t ON t.id = m.tenant_id
      WHERE u.id = $1`,
    [userId, tenantId],
  );
  return rows[0] || null;
}

export async function findUserById(userId) {
  const { rows } = await query(
    `SELECT id, email, password_hash, full_name, preferred_name, token_version, must_change_password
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

export async function findMembership(userId, tenantId) {
  const { rows } = await query(
    `SELECT m.tenant_id, m.role, m.employee_type, t.business_name, t.logo_file_id
       FROM memberships m JOIN tenants t ON t.id = m.tenant_id
      WHERE m.user_id = $1 AND m.tenant_id = $2`,
    [userId, tenantId],
  );
  return rows[0] || null;
}
