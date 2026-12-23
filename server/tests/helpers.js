// Helpers that put test data straight into the database.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../src/db/pool.js';

export const PASSWORD = 'Password123';
const HASH = bcrypt.hashSync(PASSWORD, 4); // low cost keeps tests fast

export function uniqueEmail(prefix = 'user') {
  return `${prefix}.${crypto.randomUUID().slice(0, 8)}@buildora.test`;
}

export async function createTenant({ businessName = 'Test Builders Pty Ltd', status = 'active' } = {}) {
  const { rows } = await query(
    `INSERT INTO tenants (business_name, status, suspended_reason) VALUES ($1, $2, $3) RETURNING id`,
    [businessName, status, status === 'suspended' ? 'Test suspension' : null],
  );
  return rows[0].id;
}

export async function createUser({
  tenantId,
  role = 'owner',
  email = uniqueEmail(role),
  mustChangePassword = false,
  tempExpiresAt = null,
  userStatus = 'active',
  membershipStatus = 'active',
} = {}) {
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, full_name, must_change_password, temp_password_expires_at, status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [email, HASH, `Test ${role}`, mustChangePassword, tempExpiresAt, userStatus],
  );
  const userId = rows[0].id;
  if (tenantId) {
    await query(
      `INSERT INTO memberships (user_id, tenant_id, role, status) VALUES ($1, $2, $3, $4)`,
      [userId, tenantId, role, membershipStatus],
    );
  }
  return { userId, email };
}

// A subcontractor whose documents are valid and shared, so the compliance gate (H1) lets it work.
// The subcontractor must already be on the main contractor's list and have an owner.
export async function giveDocuments(mainId, subId, { expiresOn = '2099-12-31' } = {}) {
  await query(
    `INSERT INTO user_licences (user_id, tenant_id, type, expires_on)
     SELECT user_id, tenant_id, t, $2 FROM memberships, unnest(ARRAY['Public liability insurance', 'Trade licence']) t WHERE tenant_id = $1 AND role = 'owner'`,
    [subId, expiresOn],
  );
  await query('UPDATE tenant_subcontractors SET docs_shared_at = now() WHERE main_tenant_id = $1 AND sub_tenant_id = $2', [mainId, subId]);
}

// Creates a login in a tenant and signs it in; returns { token, userId, email }
export async function signedIn(app, request, { tenantId, role = 'owner', employeeType } = {}) {
  const tid = tenantId || (await createTenant());
  const { userId, email } = await createUser({ tenantId: tid, role });
  if (employeeType) {
    await query(`UPDATE memberships SET employee_type = $1 WHERE user_id = $2`, [employeeType, userId]);
  }
  const category = { owner: 'employer', office_admin: 'employer', supervisor: 'employee', employee: 'employee', client: 'client' }[role];
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD, category });
  return { token: res.body.token, userId, email, tenantId: tid };
}
