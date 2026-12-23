// Helpers that put test data straight into the database.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { query } from '../src/db/pool.js';
import { ADMIN_AREAS, SUPERVISOR_AREAS } from '../src/lib/access.js';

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
  // Tests start with everything ticked; tests/access.test.js is about the ticks themselves
  areas = { office_admin: ADMIN_AREAS, supervisor: SUPERVISOR_AREAS }[role] ?? [],
} = {}) {
  const { rows } = await query(
    `INSERT INTO users (email, password_hash, full_name, must_change_password, temp_password_expires_at, status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [email, HASH, `Test ${role}`, mustChangePassword, tempExpiresAt, userStatus],
  );
  const userId = rows[0].id;
  if (tenantId && role === 'client') {
    await query(`INSERT INTO client_profiles (tenant_id, user_id, full_name, status) VALUES ($1, $2, $3, $4)`, [tenantId, userId, `Test ${role}`, membershipStatus]);
  } else if (tenantId) {
    await query(
      `INSERT INTO memberships (user_id, tenant_id, role, status, permissions) VALUES ($1, $2, $3, $4, $5)`,
      [userId, tenantId, role, membershipStatus, areas],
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
export async function signedIn(app, request, { tenantId, role = 'owner', employeeType, areas } = {}) {
  const tid = tenantId || (await createTenant());
  const { userId, email } = await createUser({ tenantId: tid, role, areas });
  if (employeeType) {
    await query(`UPDATE memberships SET employee_type = $1 WHERE user_id = $2`, [employeeType, userId]);
  }
  const category = { owner: 'employer', office_admin: 'admin', supervisor: 'employee', employee: 'employee' }[role];
  const res = await request(app).post(category ? '/api/v1/auth/login' : '/api/v1/auth/client/login').send({ email, password: PASSWORD, category });
  return { token: res.body.token, userId, email, tenantId: tid };
}

// What the owner does with "Orders and supplier emails" for a supervisor: on every site they are on.
// A supervisor without a site gets one first, called Order site.
export async function openOrders(tenantId, userId) {
  const { rowCount } = await query(`UPDATE project_assignments SET can_see_orders = true WHERE tenant_id = $1 AND user_id = $2`, [tenantId, userId]);
  if (rowCount) return;
  const { rows } = await query(`INSERT INTO projects (tenant_id, name, start_date, target_end_date) VALUES ($1, 'Order site', '2027-01-11', '2027-11-30') RETURNING id`, [tenantId]);
  await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project, can_see_orders) VALUES ($1, $2, $3, 'supervisor', true)`, [tenantId, rows[0].id, userId]);
}
