// Platform Admin rules (SRS 4.2)
import { query, withTransaction } from '../../db/pool.js';
import { conflict, errors, businessRule } from '../../lib/errors.js';
import { generateTempPassword, hashPassword } from '../../lib/password.js';
import { buildInvitation } from '../../lib/invitation.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, officeIds } from '../../lib/notify.js';
import { chooseTempPassword, TEMP_PASSWORD_DAYS } from '../people/people.service.js';
import { insertTenant } from '../tenants/createTenant.js';
import { planView } from '../plans/plans.service.js';
import * as repo from './admin.repository.js';

// Changes of the platform itself belong to no business, so owners never see them in their own log
const audit = (db, auth, entry) => recordAudit(db, { tenantId: null, actorUserId: auth.userId, ...entry });

export function tenantView(t) {
  return {
    id: t.id,
    businessName: t.business_name,
    abn: t.abn,
    status: t.status,
    suspendedReason: t.suspended_reason,
    createdAt: t.created_at,
    owner: t.owner_id ? { id: t.owner_id, fullName: t.owner_name, email: t.owner_email, phone: t.owner_phone } : null,
    userCount: t.user_count,
    trades: t.trades,
    mayInviteSubs: t.may_invite_subs,
    plan: planView(t),
    invitedBy: t.invited_by_id ? { id: t.invited_by_id, businessName: t.invited_by_name } : null,
  };
}

async function adminSender(auth) {
  const me = await repo.findUserBasics(auth.userId);
  return { fullName: me.full_name, email: me.email, businessName: 'Buildora' };
}

// FR-PLT-02: tenant, owner user and owner membership in one transaction
export async function createTenant(auth, input) {
  const temporaryPassword = chooseTempPassword(input.temporaryPassword);
  const passwordHash = await hashPassword(temporaryPassword);

  const { tenantId, hadLogin } = await withTransaction((db) => insertTenant(db, input, { passwordHash, status: 'active', createdBy: auth.userId, joinExisting: true }));

  const tenant = tenantView(await repo.findTenant(tenantId));
  const invitation = await buildInvitation({
    roleKey: 'owner',
    person: { fullName: input.ownerFullName, email: input.ownerEmail, phone: input.ownerPhone },
    businessName: input.businessName,
    temporaryPassword: hadLogin ? 'the password you already use for Buildora' : temporaryPassword,
    sender: await adminSender(auth),
  });
  return { tenant, invitation };
}

export async function getTenant(id) {
  const t = await repo.findTenant(id);
  if (!t) throw errors.notFound('Contractor');
  return tenantView(t);
}

export async function listTenants(filters) {
  return { items: (await repo.listTenants(filters)).map(tenantView) };
}

// FR-PLT-04 and FR-PLT-08: only the Platform Admin suspends, reactivates or activates
export async function suspendTenant(auth, id, reason) {
  await withTransaction(async (db) => {
    const { rows: [t] } = await db.query('SELECT status, business_name FROM tenants WHERE id = $1 FOR UPDATE', [id]);
    if (!t) throw errors.notFound('Contractor');
    if (t.status === 'suspended') throw businessRule('ALREADY_SUSPENDED', 'This contractor is already suspended.');
    await repo.setTenantStatus(id, 'suspended', reason, db);
    await audit(db, auth, { action: 'update', entityType: 'tenant', entityId: id, summary: `Suspended ${t.business_name}`,
      before: { status: t.status, reason: null }, after: { status: 'suspended', reason } });
  });
  return getTenant(id);
}

export async function reactivateTenant(auth, id) {
  await withTransaction(async (db) => {
    const { rows } = await db.query('SELECT status, business_name, invited_by_tenant_id FROM tenants WHERE id = $1 FOR UPDATE', [id]);
    const before = rows[0];
    if (!before) throw errors.notFound('Contractor');
    if (before.status === 'active') throw businessRule('ALREADY_ACTIVE', 'This contractor is already active.');
    await repo.setTenantStatus(id, 'active', null, db);
    await audit(db, auth, { action: 'update', entityType: 'tenant', entityId: id, summary: `${before.status === 'pending' ? 'Activated' : 'Reactivated'} ${before.business_name}`,
      before: { status: before.status }, after: { status: 'active' } });
    if (before.status === 'pending') await welcomeInvited(db, id, before);
  });
  return getTenant(id);
}

// CT-07: the starting password ran while the owner could not sign in, so its days start again now
async function welcomeInvited(db, id, tenant) {
  await db.query(
    `UPDATE users u SET temp_password_expires_at = now() + make_interval(days => $2)
       FROM memberships m WHERE m.user_id = u.id AND m.tenant_id = $1 AND m.role = 'owner' AND u.must_change_password`,
    [id, TEMP_PASSWORD_DAYS],
  );
  if (!tenant.invited_by_tenant_id) return;
  await notify(db, {
    tenantId: tenant.invited_by_tenant_id, userIds: await officeIds(db, tenant.invited_by_tenant_id, 'subcontractors'), kind: 'subcontractor',
    title: `${tenant.business_name} is now active on Buildora`, body: 'Let them know they can sign in.', link: `/subcontractors/${id}`,
  });
}

// FR-PLT-09
export async function setMayInvite(auth, id, allowed) {
  await withTransaction(async (db) => {
    const { rows: [t] } = await db.query('SELECT business_name, may_invite_subs FROM tenants WHERE id = $1 FOR UPDATE', [id]);
    if (!t) throw errors.notFound('Contractor');
    if (t.may_invite_subs === allowed) return;
    await repo.setMayInvite(db, id, allowed);
    await audit(db, auth, { action: 'update', entityType: 'tenant', entityId: id, summary: `${allowed ? 'Allowed' : 'Stopped'} ${t.business_name} inviting subcontractors`,
      before: { mayInvite: !allowed }, after: { mayInvite: allowed } });
  });
  return getTenant(id);
}

// FR-AUTH-14: a new starting password for the owner, shared with a new invitation
export async function resetOwnerPassword(auth, tenantId) {
  const t = await getTenant(tenantId);
  if (!t.owner) throw errors.notFound('Owner');
  if (t.owner.id === auth.userId) throw businessRule('OWN_LOGIN', 'This is your own login. Change its password in your profile.');
  const temporaryPassword = generateTempPassword();
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE users SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL,
              temp_password_expires_at = now() + make_interval(days => $3), token_version = token_version + 1
        WHERE id = $1`,
      [t.owner.id, await hashPassword(temporaryPassword), TEMP_PASSWORD_DAYS],
    );
    await audit(db, auth, { action: 'update', entityType: 'tenant', entityId: tenantId, summary: `Reset the password of the owner of ${t.businessName}` });
  });
  const invitation = await buildInvitation({
    roleKey: 'owner',
    person: t.owner,
    businessName: t.businessName,
    temporaryPassword,
    sender: await adminSender(auth),
  });
  return { tenant: t, invitation };
}

// Someone who works for several businesses cannot get a new password from one of them, so Buildora does it
export async function resetPasswordByEmail(auth, email) {
  const { rows } = await query(
    `SELECT u.id, u.full_name AS "fullName", u.email, u.phone, m.role, m.tenant_id AS "tenantId", t.business_name AS "businessName"
       FROM users u JOIN (SELECT user_id, tenant_id, role, status, created_at FROM memberships
                          UNION ALL SELECT user_id, tenant_id, 'client', status, created_at FROM client_profiles WHERE link_code_hash IS NULL) m ON m.user_id = u.id AND m.status = 'active' JOIN tenants t ON t.id = m.tenant_id AND t.status = 'active'
      WHERE u.email = $1 AND u.status = 'active' AND NOT u.is_platform_admin ORDER BY m.role = 'client', m.created_at`, [email]);
  if (!rows.length) throw errors.validation({ email: 'No active login has this email' });
  const [person] = rows;
  const temporaryPassword = generateTempPassword();
  const hash = await hashPassword(temporaryPassword);
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE users SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL,
              temp_password_expires_at = now() + make_interval(days => $3), token_version = token_version + 1 WHERE id = $1`, [person.id, hash, TEMP_PASSWORD_DAYS]);
    for (const { tenantId } of rows) await recordAudit(db, { tenantId, actorUserId: auth.userId, action: 'update', entityType: 'user', entityId: person.id, summary: `Buildora reset the password of ${person.fullName}` });
  });
  const invitation = await buildInvitation({ roleKey: person.role, person, businessName: person.businessName, temporaryPassword, sender: await adminSender(auth) });
  return { person: { fullName: person.fullName, email: person.email }, invitation };
}

export function stats() {
  return repo.tenantStats();
}

// ---- Trade categories (FR-PLT-07) ----
const tradeView = (r) => ({ id: r.id, name: r.name, status: r.status, sortOrder: r.sort_order, tenantCount: r.tenant_count ?? 0 });

export async function listTrades() {
  return { items: (await repo.listTrades()).map(tradeView) };
}

function duplicateTrade(err) {
  if (err.code === '23505') {
    return conflict('TRADE_EXISTS', 'A trade with this name already exists.', { name: 'This trade already exists' });
  }
  return err;
}

export async function createTrade(auth, name) {
  return withTransaction(async (db) => {
    try {
      const { rows } = await db.query(
        `INSERT INTO trade_categories (name, sort_order)
         VALUES ($1, (SELECT COALESCE(max(sort_order), 0) + 1 FROM trade_categories))
         RETURNING id, name, status, sort_order`,
        [name],
      );
      await audit(db, auth, { action: 'create', entityType: 'trade', entityId: rows[0].id, summary: `Added the trade ${name}`, after: { name } });
      return tradeView(rows[0]);
    } catch (err) {
      throw duplicateTrade(err);
    }
  });
}

export async function updateTrade(auth, id, { name, status }) {
  return withTransaction(async (db) => {
    try {
      const { rows: [before] } = await db.query('SELECT name, status FROM trade_categories WHERE id = $1 FOR UPDATE', [id]);
      const { rows } = await db.query(
        `UPDATE trade_categories SET name = COALESCE($2, name), status = COALESCE($3, status)
          WHERE id = $1 RETURNING id, name, status, sort_order`,
        [id, name ?? null, status ?? null],
      );
      if (!rows[0]) throw errors.notFound('Trade');
      await audit(db, auth, { action: 'update', entityType: 'trade', entityId: id, summary: `Changed the trade ${rows[0].name}`, before, after: { name: rows[0].name, status: rows[0].status } });
      return tradeView(rows[0]);
    } catch (err) {
      throw duplicateTrade(err);
    }
  });
}

// ---- Invitation templates (FR-AUTH-12) ----
const templateView = (r) => ({ roleKey: r.role_key, roleName: r.role_name, introLine: r.intro_line, body: r.body, updatedAt: r.updated_at });

export async function listTemplates() {
  return { items: (await repo.listInvitationTemplates()).map(templateView) };
}

export async function updateTemplate(auth, roleKey, input) {
  return withTransaction(async (db) => {
    const row = await repo.updateInvitationTemplate(db, roleKey, input, auth.userId);
    if (!row) throw errors.notFound('Template');
    await audit(db, auth, { action: 'update', entityType: 'invitation_template', entityId: row.id, summary: `Changed the invitation message for ${row.role_name}` });
    return templateView(row);
  });
}
