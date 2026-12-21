// Shared by staff and clients: create a login inside the current tenant and build its invitation
// (FR-AUTH-08, FR-AUTH-11, FR-USR-02, System Design 6.3).
import { query, withTransaction } from '../../db/pool.js';
import { conflict, errors } from '../../lib/errors.js';
import { generateTempPassword, hashPassword, meetsPasswordRules, PASSWORD_RULE_MESSAGE } from '../../lib/password.js';
import { buildInvitation } from '../../lib/invitation.js';

export const TEMP_PASSWORD_DAYS = 7;

export function chooseTempPassword(typed) {
  if (typed === undefined) return generateTempPassword();
  if (!meetsPasswordRules(typed)) throw errors.validation({ temporaryPassword: PASSWORD_RULE_MESSAGE });
  return typed;
}

// The person sending the invitation: name, email and business of the signed-in user
export async function senderFor(auth) {
  const { rows } = await query(
    `SELECT u.full_name, u.email, t.business_name FROM users u, tenants t WHERE u.id = $1 AND t.id = $2`,
    [auth.userId, auth.tenantId],
  );
  return { fullName: rows[0].full_name, email: rows[0].email, businessName: rows[0].business_name };
}

// Creates user + membership (+ optional extra rows through `extra`) in one transaction
export async function createLogin(auth, { fullName, email, phone, role, employeeType, temporaryPassword }, extra) {
  const password = chooseTempPassword(temporaryPassword);
  const passwordHash = await hashPassword(password);

  const userId = await withTransaction(async (db) => {
    const existing = await db.query(`SELECT 1 FROM users WHERE email = $1`, [email]);
    if (existing.rowCount) {
      throw conflict('EMAIL_IN_USE', 'This email already has a Buildora login.', {
        email: 'This email already has a Buildora login',
      });
    }
    const u = await db.query(
      `INSERT INTO users (email, password_hash, full_name, phone, must_change_password, temp_password_expires_at)
       VALUES ($1, $2, $3, $4, true, now() + make_interval(days => $5)) RETURNING id`,
      [email, passwordHash, fullName, phone || null, TEMP_PASSWORD_DAYS],
    );
    const id = u.rows[0].id;
    await db.query(
      `INSERT INTO memberships (user_id, tenant_id, role, employee_type, created_by) VALUES ($1, $2, $3, $4, $5)`,
      [id, auth.tenantId, role, role === 'employee' ? employeeType || 'tfn' : null, auth.userId],
    );
    if (extra) await extra(db, id);
    return id;
  });

  const sender = await senderFor(auth);
  const invitation = await buildInvitation({
    roleKey: role,
    person: { fullName, email, phone },
    businessName: sender.businessName,
    temporaryPassword: password,
    sender,
  });
  return { userId, invitation };
}

// FR-AUTH-14: new starting password; old sessions end
export async function resetPassword(auth, person, roleKey) {
  const temporaryPassword = generateTempPassword();
  await query(
    `UPDATE users SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL,
            temp_password_expires_at = now() + make_interval(days => $3), token_version = token_version + 1
      WHERE id = $1`,
    [person.id, await hashPassword(temporaryPassword), TEMP_PASSWORD_DAYS],
  );
  const sender = await senderFor(auth);
  return buildInvitation({ roleKey, person, businessName: sender.businessName, temporaryPassword, sender });
}
