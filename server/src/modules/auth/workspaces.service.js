// "Working with" (A5): the businesses of one login, and going from one to the other
import { query } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { signToken } from '../../lib/token.js';
import { accept, decline, forPerson } from '../people/teamInvitations.js';
import * as repo from './auth.repository.js';
import { userView } from './auth.service.js';

export async function list(auth) {
  const [{ rows }, invitations] = await Promise.all([
    query(
      `SELECT t.id AS "tenantId", t.business_name AS "businessName", m.role, m.employee_type AS "employeeType",
              (SELECT count(*)::int FROM notifications n WHERE n.tenant_id = t.id AND n.user_id = m.user_id AND n.read_at IS NULL) AS unread
         FROM memberships m JOIN tenants t ON t.id = m.tenant_id AND t.status = 'active'
        WHERE m.user_id = $1 AND m.status = 'active' ORDER BY lower(t.business_name), t.id`, [auth.userId]),
    forPerson(auth.userId),
  ]);
  return { items: rows.map((r) => ({ ...r, isCurrent: r.tenantId === auth.tenantId })), invitations };
}

// A new token for the other business. The role comes from the membership there, never from the request.
export async function switchTo(auth, tenantId) {
  const membership = (await repo.findMemberships(auth.userId)).find((m) => m.tenant_id === tenantId && m.status === 'active' && m.tenant_status === 'active');
  if (!membership) throw errors.notFound('Business');
  const user = await repo.findUserById(auth.userId);
  const token = signToken({ userId: user.id, tenantId, role: membership.role, tokenVersion: user.token_version, mustChangePassword: false });
  return { token, user: userView(user, membership.role, membership) };
}

export async function acceptInvitation(auth, id, code) {
  await accept(auth, id, code);
  return list(auth);
}
export async function declineInvitation(auth, id) {
  await decline(auth, id);
  return list(auth);
}
