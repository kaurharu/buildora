// Someone who already has a Buildora login joins a second business (A5, FR-USR-02).
// Nobody checks email addresses when a login is made, so the email alone is no proof of who somebody is. That is why the
// person needs a code: the business gives it to them directly, and only then they get access.
import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { clientLoginUrl, firstNameOf } from '../../lib/invitation.js';
import { notify, officeIds } from '../../lib/notify.js';
import { saveFirstJobRoles } from '../jobRoles/jobRoles.js';

const CODE_DAYS = 7;
const MAX_ATTEMPTS = 5;
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no look-alikes such as O and 0
const ROLE_TEXT = { office_admin: 'Admin', supervisor: 'Site Supervisor', employee: 'Employee' };

const newCode = () => Array.from({ length: 8 }, () => CHARS[crypto.randomInt(CHARS.length)]).join('');
const hashOf = (code) => crypto.createHash('sha256').update(code).digest('hex');
const clean = (typed) => typed.toUpperCase().replace(/[^A-Z0-9]/g, '');

// For someone whose login opens more than this business. No single business may change such a login.
export const sharedLogin = () => businessRule('SHARED_LOGIN', 'This person also uses this login outside your business, so only they can change it.');

// Null when the email is new. Otherwise it invites that login and returns the message to share.
export async function inviteExisting(auth, { fullName, email, phone, role, employeeType, permissions = [], jobRoles = [] }) {
  const { rows: [user] } = await query(
    `SELECT u.id, u.status, u.is_platform_admin, m.role AS member_role,
            EXISTS (SELECT 1 FROM memberships o WHERE o.user_id = u.id AND o.status = 'active') AS has_team FROM users u LEFT JOIN memberships m ON m.user_id = u.id AND m.tenant_id = $2 WHERE u.email = $1`, [email, auth.tenantId]);
  if (!user) return null;
  const refuse = (message) => conflict('EMAIL_IN_USE', `${message}.`, { email: message });
  if (user.member_role) throw refuse('This person is already in your staff list');
  if (user.status !== 'active' || user.is_platform_admin) throw refuse('This email already has a Buildora login');

  const code = newCode();
  const sender = await withTransaction(async (db) => {
    const { rows: [s] } = await db.query('SELECT u.full_name AS name, u.email, t.business_name AS business FROM users u, tenants t WHERE u.id = $1 AND t.id = $2', [auth.userId, auth.tenantId]);
    // Inviting the same person again gives a new code; the old one stops working
    const { rows: [i] } = await db.query(
      `INSERT INTO team_invitations (tenant_id, user_id, full_name, role, employee_type, code_hash, expires_at, created_by, permissions, job_roles)
       VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7), $8, $9, $10)
       ON CONFLICT (tenant_id, user_id) DO UPDATE SET full_name = EXCLUDED.full_name, role = EXCLUDED.role, employee_type = EXCLUDED.employee_type,
         code_hash = EXCLUDED.code_hash, expires_at = EXCLUDED.expires_at, created_by = EXCLUDED.created_by, permissions = EXCLUDED.permissions, job_roles = EXCLUDED.job_roles, attempts = 0
       RETURNING (xmax = 0) AS is_new`,
      [auth.tenantId, user.id, fullName, role, role === 'employee' ? employeeType || 'tfn' : null, hashOf(code), CODE_DAYS, auth.userId, permissions, jobRoles]);
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'create', entityType: 'user', entityId: user.id,
      summary: `Invited ${fullName} to the team as ${ROLE_TEXT[role]}`, after: { fullName, email, role } });
    if (i.is_new) {
      const { rows: others } = await db.query(`SELECT m.tenant_id FROM memberships m JOIN tenants t ON t.id = m.tenant_id AND t.status = 'active' WHERE m.user_id = $1 AND m.status = 'active'`, [user.id]);
      for (const o of others) await notify(db, { tenantId: o.tenant_id, userIds: [user.id], kind: 'assigned', title: `${s.business} wants to add you to their team`, body: 'Use the code from their message.', link: '/working-with' });
    }
    return s;
  });
  return {
    subject: `Join ${sender.business} on Buildora`,
    email, phone: phone || null,
    message: [
      `Hi ${firstNameOf(fullName)},`, '',
      `${sender.business} wants to add you to their team on Buildora as ${ROLE_TEXT[role]}.`,
      'You already have a Buildora login with this email, so you keep your own password.', '',
      `1. Sign in at ${user.has_team ? env.appUrl : clientLoginUrl}`, '2. Open the menu and tap "Working with"', `3. Type this code: ${code.slice(0, 4)}-${code.slice(4)}`, '',
      `The code works for ${CODE_DAYS} days.`, '', sender.name, sender.business, sender.email,
    ].join('\n'),
  };
}

export async function listOpen(auth) {
  const { rows } = await query(
    `SELECT i.id, i.full_name AS "fullName", u.email, i.role, i.employee_type AS "employeeType", i.expires_at AS "expiresAt", (i.expires_at < now() OR i.attempts >= $2) AS expired
       FROM team_invitations i JOIN users u ON u.id = i.user_id WHERE i.tenant_id = $1 ORDER BY i.created_at, i.id LIMIT 200`, [auth.tenantId, MAX_ATTEMPTS]);
  return { items: rows };
}

export async function cancel(auth, id) {
  await withTransaction(async (db) => {
    const { rows: [i] } = await db.query('DELETE FROM team_invitations WHERE tenant_id = $1 AND id = $2 RETURNING user_id, full_name, role', [auth.tenantId, id]);
    if (!i) throw errors.notFound('Invitation');
    if (i.role === 'office_admin' && auth.role !== 'owner') throw errors.forbidden();
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'delete', entityType: 'user', entityId: i.user_id, summary: `Cancelled the invitation of ${i.full_name}` });
  });
}

// The side of the invited person
export async function forPerson(userId) {
  const { rows } = await query(
    `SELECT i.id, t.business_name AS "businessName", i.role, i.employee_type AS "employeeType" FROM team_invitations i JOIN tenants t ON t.id = i.tenant_id AND t.status = 'active'
      WHERE i.user_id = $1 AND i.expires_at > now() AND i.attempts < $2 ORDER BY i.created_at, i.id`, [userId, MAX_ATTEMPTS]);
  return rows;
}

export async function accept(auth, id, typed) {
  // Counting comes first and stays, also when the code is wrong: so nobody can try all codes
  const { rows: [i] } = await query(
    `UPDATE team_invitations SET attempts = attempts + 1 WHERE id = $1 AND user_id = $2 AND expires_at > now() AND attempts < $3 RETURNING code_hash AS hash, attempts`, [id, auth.userId, MAX_ATTEMPTS]);
  if (!i) throw businessRule('INVITATION_ENDED', 'This invitation does not work any more. Ask the business for a new one.');
  if (!crypto.timingSafeEqual(Buffer.from(i.hash), Buffer.from(hashOf(clean(typed))))) {
    const left = MAX_ATTEMPTS - i.attempts;
    throw errors.validation({ code: left ? `This code is not right. You can try ${left} more ${left === 1 ? 'time' : 'times'}.` : 'This code is not right. Ask the business for a new one.' });
  }
  await withTransaction(async (db) => {
    const { rows: [done] } = await db.query('DELETE FROM team_invitations WHERE id = $1 AND code_hash = $2 RETURNING tenant_id AS "tenantId", role, employee_type AS "employeeType", permissions, job_roles AS "jobRoles", created_by AS "createdBy"', [id, i.hash]);
    if (!done) throw businessRule('INVITATION_ENDED', 'This invitation does not work any more. Ask the business for a new one.');
    await db.query('INSERT INTO memberships (user_id, tenant_id, role, employee_type, permissions, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [auth.userId, done.tenantId, done.role, done.employeeType, done.permissions, done.createdBy]);
    await saveFirstJobRoles(db, done.tenantId, auth.userId, done.jobRoles);
    const { rows: [u] } = await db.query('SELECT full_name AS name FROM users WHERE id = $1', [auth.userId]);
    await recordAudit(db, { tenantId: done.tenantId, actorUserId: auth.userId, action: 'create', entityType: 'user', entityId: auth.userId, summary: `${u.name} joined the team as ${ROLE_TEXT[done.role]}` });
    await notify(db, { tenantId: done.tenantId, userIds: await officeIds(db, done.tenantId, 'users'), exceptUserId: auth.userId, kind: 'assigned', title: `${u.name} joined your team`, body: ROLE_TEXT[done.role], link: `/users/${auth.userId}` });
  });
}

export async function decline(auth, id) {
  await withTransaction(async (db) => {
    const { rows: [i] } = await db.query('DELETE FROM team_invitations WHERE id = $1 AND user_id = $2 RETURNING tenant_id AS "tenantId", full_name AS name', [id, auth.userId]);
    if (!i) throw errors.notFound('Invitation');
    await notify(db, { tenantId: i.tenantId, userIds: await officeIds(db, i.tenantId, 'users'), kind: 'assigned', title: `${i.name} said no to your invitation`, link: '/users' });
  });
}
