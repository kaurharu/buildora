// Shared by staff and clients: create a login for the current tenant and build its invitation
// (FR-AUTH-08, FR-AUTH-11, FR-USR-02, System Design 6.3).
import { query, withTransaction } from '../../db/pool.js';
import { conflict, errors } from '../../lib/errors.js';
import { generateTempPassword, hashPassword, meetsPasswordRules, PASSWORD_RULE_MESSAGE } from '../../lib/password.js';
import { saveFirstJobRoles } from '../jobRoles/jobRoles.js';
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

// A client whose email may already have a login. The business sees no difference: it gets the same kind of invitation.
// For a new email the starting password opens the login; otherwise it is the code that connects the login (clientLinks.js).
export async function createClient(auth, { fullName, email, phone, postalAddress, notes, temporaryPassword }) {
  const password = chooseTempPassword(temporaryPassword);
  const hash = await hashPassword(password);
  const userId = await withTransaction(async (db) => {
    const { rows: [added] } = await db.query(
      `INSERT INTO users (email, password_hash, full_name, phone, must_change_password, temp_password_expires_at)
       VALUES ($1, $2, $3, $4, true, now() + make_interval(days => $5)) ON CONFLICT (email) DO NOTHING RETURNING id`,
      [email, hash, fullName, phone || null, TEMP_PASSWORD_DAYS],
    );
    const id = added?.id ?? (await db.query('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
    const { rowCount } = await db.query(
      `INSERT INTO client_profiles (tenant_id, user_id, full_name, phone, postal_address, notes, created_by, link_code_hash, link_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8::text IS NOT NULL THEN now() + make_interval(days => $9) END) ON CONFLICT (tenant_id, user_id) DO NOTHING`,
      [auth.tenantId, id, fullName, phone || null, postalAddress || null, notes || null, auth.userId, added ? null : hash, TEMP_PASSWORD_DAYS],
    );
    if (!rowCount) throw conflict('EMAIL_IN_USE', 'This person is already your client.', { email: 'This person is already your client' });
    return id;
  });
  return { userId, invitation: await clientInvitation(auth, { fullName, email, phone }, password) };
}

async function clientInvitation(auth, person, temporaryPassword) {
  const sender = await senderFor(auth);
  return buildInvitation({ roleKey: 'client', person, businessName: sender.businessName, temporaryPassword, sender });
}

// A new starting password for a client. Only a login that belongs to nobody but this business gets a new password.
// Any other login keeps its own password and connects again with the starting password. The business sees no difference.
export async function resetClient(auth, client) {
  const temporaryPassword = generateTempPassword();
  const hash = await hashPassword(temporaryPassword);
  const { rowCount } = await query(
    `UPDATE users u SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL,
            temp_password_expires_at = now() + make_interval(days => $4), token_version = token_version + 1
      WHERE u.id = $1 AND NOT u.is_platform_admin
        AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id)
        AND NOT EXISTS (SELECT 1 FROM client_profiles c WHERE c.user_id = u.id AND c.link_code_hash IS NULL AND c.tenant_id <> $3)
        AND EXISTS (SELECT 1 FROM client_profiles c WHERE c.user_id = u.id AND c.link_code_hash IS NULL AND c.tenant_id = $3)`,
    [client.id, hash, auth.tenantId, TEMP_PASSWORD_DAYS],
  );
  if (!rowCount) {
    await query(
      `UPDATE client_profiles SET link_code_hash = $3, link_expires_at = now() + make_interval(days => $4), link_attempts = 0 WHERE tenant_id = $1 AND user_id = $2`,
      [auth.tenantId, client.id, hash, TEMP_PASSWORD_DAYS],
    );
  }
  return clientInvitation(auth, client, temporaryPassword);
}

// Creates user + membership in one transaction
export async function createLogin(auth, { fullName, email, phone, role, employeeType, permissions = [], jobRoles = [], temporaryPassword }) {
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
      `INSERT INTO memberships (user_id, tenant_id, role, employee_type, permissions, created_by) VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, auth.tenantId, role, role === 'employee' ? employeeType || 'tfn' : null, permissions, auth.userId],
    );
    await saveFirstJobRoles(db, auth.tenantId, id, jobRoles);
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
