// "Working with" (A5): the businesses of one login, and going from one to the other
import { query } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { signToken } from '../../lib/token.js';
import { connectOne, pendingFor } from '../clients/clientLinks.js';
import { accept, decline, forPerson } from '../people/teamInvitations.js';
import * as repo from './auth.repository.js';
import { userView } from './auth.service.js';

export async function list(auth) {
  const [{ rows }, team, client] = await Promise.all([
    query(
      `SELECT t.id AS "tenantId", t.business_name AS "businessName", m.role, m.employee_type AS "employeeType",
              (SELECT count(*)::int FROM notifications n WHERE n.tenant_id = t.id AND n.user_id = $1 AND n.for_client = (m.role = 'client') AND n.read_at IS NULL) AS unread
         FROM (SELECT tenant_id, role, employee_type FROM memberships WHERE user_id = $1 AND status = 'active'
               UNION ALL SELECT tenant_id, 'client', NULL FROM client_profiles WHERE user_id = $1 AND status = 'active' AND link_code_hash IS NULL) m
         JOIN tenants t ON t.id = m.tenant_id AND t.status = 'active'
        ORDER BY lower(t.business_name), t.id, m.role = 'client'`, [auth.userId]),
    forPerson(auth.userId),
    pendingFor(auth.userId),
  ]);
  return { items: rows.map((r) => ({ ...r, isCurrent: r.tenantId === auth.tenantId && (r.role === 'client') === (auth.role === 'client') })), invitations: [...team, ...client] };
}

// A new token for the other business or role. The role comes from the database, never from the request.
export async function switchTo(auth, { tenantId, asClient }) {
  const mine = asClient ? (await repo.findClientLinks(auth.userId)).filter((c) => !c.is_pending) : await repo.findMemberships(auth.userId);
  const membership = mine.find((m) => m.tenant_id === tenantId && m.status === 'active' && m.tenant_status === 'active');
  if (!membership) throw errors.notFound('Business');
  const user = await repo.findUserById(auth.userId);
  const token = signToken({ userId: user.id, tenantId, role: membership.role, tokenVersion: user.token_version, mustChangePassword: false });
  return { token, user: userView(user, membership.role, membership) };
}

export async function acceptInvitation(auth, id, code) {
  if (!(await connectOne(auth.userId, id, code))) await accept(auth, id, code);
  return list(auth);
}
export async function declineInvitation(auth, id) {
  await decline(auth, id);
  return list(auth);
}
