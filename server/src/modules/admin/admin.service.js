// Platform Admin rules (SRS 4.2)
import { withTransaction } from '../../db/pool.js';
import { conflict, errors, businessRule } from '../../lib/errors.js';
import { generateTempPassword, hashPassword, meetsPasswordRules, PASSWORD_RULE_MESSAGE } from '../../lib/password.js';
import { buildInvitation } from '../../lib/invitation.js';
import * as repo from './admin.repository.js';

const TEMP_PASSWORD_DAYS = 7;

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
  };
}

async function adminSender(auth) {
  const me = await repo.findUserBasics(auth.userId);
  return { fullName: me.full_name, email: me.email, businessName: 'Buildora' };
}

function chooseTempPassword(typed) {
  if (typed === undefined) return generateTempPassword();
  if (!meetsPasswordRules(typed)) throw errors.validation({ temporaryPassword: PASSWORD_RULE_MESSAGE });
  return typed;
}

// FR-PLT-02: tenant, owner user and owner membership in one transaction
export async function createTenant(auth, input) {
  const temporaryPassword = chooseTempPassword(input.temporaryPassword);
  const passwordHash = await hashPassword(temporaryPassword);

  const tenantId = await withTransaction(async (db) => {
    const existing = await db.query(`SELECT 1 FROM users WHERE email = $1`, [input.ownerEmail]);
    if (existing.rowCount) {
      throw conflict('EMAIL_IN_USE', 'This email already has a Buildora login.', {
        ownerEmail: 'This email already has a Buildora login',
      });
    }
    const trades = await db.query(
      `SELECT id FROM trade_categories WHERE id = ANY($1::uuid[]) AND status = 'active'`,
      [input.tradeIds],
    );
    if (trades.rowCount !== new Set(input.tradeIds).size) {
      throw errors.validation({ tradeIds: 'Choose trades from the list' });
    }

    const t = await db.query(
      `INSERT INTO tenants (business_name, abn, status, created_by) VALUES ($1, $2, 'active', $3) RETURNING id`,
      [input.businessName, input.abn || null, auth.userId],
    );
    const id = t.rows[0].id;
    for (const tradeId of new Set(input.tradeIds)) {
      await db.query(`INSERT INTO tenant_trades (tenant_id, trade_category_id) VALUES ($1, $2)`, [id, tradeId]);
    }
    const u = await db.query(
      `INSERT INTO users (email, password_hash, full_name, phone, must_change_password, temp_password_expires_at)
       VALUES ($1, $2, $3, $4, true, now() + make_interval(days => $5)) RETURNING id`,
      [input.ownerEmail, passwordHash, input.ownerFullName, input.ownerPhone || null, TEMP_PASSWORD_DAYS],
    );
    await db.query(
      `INSERT INTO memberships (user_id, tenant_id, role, created_by) VALUES ($1, $2, 'owner', $3)`,
      [u.rows[0].id, id, auth.userId],
    );
    return id;
  });

  const tenant = tenantView(await repo.findTenant(tenantId));
  const invitation = await buildInvitation({
    roleKey: 'owner',
    person: { fullName: input.ownerFullName, email: input.ownerEmail, phone: input.ownerPhone },
    businessName: input.businessName,
    temporaryPassword,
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
export async function suspendTenant(id, reason) {
  const t = await getTenant(id);
  if (t.status === 'suspended') throw businessRule('ALREADY_SUSPENDED', 'This contractor is already suspended.');
  await repo.setTenantStatus(id, 'suspended', reason);
  return getTenant(id);
}

export async function reactivateTenant(id) {
  const t = await getTenant(id);
  if (t.status === 'active') throw businessRule('ALREADY_ACTIVE', 'This contractor is already active.');
  await repo.setTenantStatus(id, 'active');
  return getTenant(id);
}

// FR-AUTH-14: a new starting password for the owner, shared with a new invitation
export async function resetOwnerPassword(auth, tenantId) {
  const t = await getTenant(tenantId);
  if (!t.owner) throw errors.notFound('Owner');
  const temporaryPassword = generateTempPassword();
  await withTransaction(async (db) => {
    await db.query(
      `UPDATE users SET password_hash = $2, must_change_password = true, failed_logins = 0, locked_until = NULL,
              temp_password_expires_at = now() + make_interval(days => $3), token_version = token_version + 1
        WHERE id = $1`,
      [t.owner.id, await hashPassword(temporaryPassword), TEMP_PASSWORD_DAYS],
    );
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

export async function createTrade(name) {
  return withTransaction(async (db) => {
    try {
      const { rows } = await db.query(
        `INSERT INTO trade_categories (name, sort_order)
         VALUES ($1, (SELECT COALESCE(max(sort_order), 0) + 1 FROM trade_categories))
         RETURNING id, name, status, sort_order`,
        [name],
      );
      return tradeView(rows[0]);
    } catch (err) {
      throw duplicateTrade(err);
    }
  });
}

export async function updateTrade(id, { name, status }) {
  return withTransaction(async (db) => {
    try {
      const { rows } = await db.query(
        `UPDATE trade_categories SET name = COALESCE($2, name), status = COALESCE($3, status)
          WHERE id = $1 RETURNING id, name, status, sort_order`,
        [id, name ?? null, status ?? null],
      );
      if (!rows[0]) throw errors.notFound('Trade');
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
  const row = await repo.updateInvitationTemplate(roleKey, input, auth.userId);
  if (!row) throw errors.notFound('Template');
  return templateView(row);
}
