// Creates a contractor, its trades, its owner login and the owner's membership (FR-PLT-02).
// Shared by the Platform Admin (active at once) and an invitation from another contractor (pending, CT-07).
// Call it inside withTransaction, so everything is saved together or not at all.
import { conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { addBuiltIn } from '../costCodes/builtInCodes.js';
import { TEMP_PASSWORD_DAYS } from '../people/people.service.js';

const emailInUse = () =>
  conflict('EMAIL_IN_USE', 'This email already has a Buildora login.', { ownerEmail: 'This email already has a Buildora login' });

export async function insertTenant(db, input, { passwordHash, status, createdBy, invitedByTenantId = null, joinExisting = false }) {
  const tradeIds = [...new Set(input.tradeIds)];
  const trades = await db.query(`SELECT id, name FROM trade_categories WHERE id = ANY($1::uuid[]) AND status = 'active'`, [tradeIds]);
  if (trades.rowCount !== tradeIds.length) throw errors.validation({ tradeIds: 'Choose trades from the list' });

  // The unique email decides, so two people adding the same business at once cannot create it twice
  const u = await db.query(
    `INSERT INTO users (email, password_hash, full_name, phone, must_change_password, temp_password_expires_at)
     VALUES ($1, $2, $3, $4, true, now() + make_interval(days => $5)) ON CONFLICT (email) DO NOTHING RETURNING id`,
    [input.ownerEmail, passwordHash, input.ownerFullName, input.ownerPhone || null, TEMP_PASSWORD_DAYS],
  );
  // The Platform Admin may give a first business to someone who already has a login: that person keeps their own password
  const owner = u.rows[0] ?? (joinExisting ? (await db.query(
    `SELECT id FROM users u WHERE email = $1 AND status = 'active' AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = u.id AND m.role = 'owner')`,
    [input.ownerEmail])).rows[0] : null);
  if (!owner) throw emailInUse();

  const t = await db.query(
    `INSERT INTO tenants (business_name, abn, status, created_by, invited_by_tenant_id) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [input.businessName, input.abn || null, status, createdBy, invitedByTenantId],
  );
  const tenantId = t.rows[0].id;
  await db.query('INSERT INTO tenant_trades (tenant_id, trade_category_id) SELECT $1, unnest($2::uuid[])', [tenantId, tradeIds]);
  await addBuiltIn(db, { tenantId, userId: createdBy }, trades.rows.map((r) => r.name));
  await db.query(`INSERT INTO memberships (user_id, tenant_id, role, created_by) VALUES ($1, $2, 'owner', $3)`, [owner.id, tenantId, createdBy]);
  await recordAudit(db, { tenantId: null, actorUserId: createdBy, action: 'create', entityType: 'tenant', entityId: tenantId,
    summary: `${invitedByTenantId ? 'Invited' : 'Added'} ${input.businessName}`, after: { businessName: input.businessName, status } });
  return { tenantId, hadLogin: !u.rowCount };
}
