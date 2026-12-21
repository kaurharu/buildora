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
