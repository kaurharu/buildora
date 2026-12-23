// Inviting a business that is not on Buildora yet (CT-07). It becomes a normal contractor of its own,
// waiting until the Platform Admin activates it. A business that is already here is added to the list instead (CT-08).
import { query, withTransaction } from '../../db/pool.js';
import { AppError, conflict } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { buildInvitation } from '../../lib/invitation.js';
import { recordAudit } from '../../lib/audit.js';
import { chooseTempPassword, senderFor } from '../people/people.service.js';
import { insertTenant } from '../tenants/createTenant.js';
import * as repo from './subcontractors.repository.js';
import { get } from './subcontractors.service.js';

export async function mayInvite(tenantId) {
  const { rows } = await query('SELECT may_invite_subs FROM tenants WHERE id = $1', [tenantId]);
  return rows[0].may_invite_subs;
}

async function businessOwnedBy(email) {
  const { rows } = await query(
    `SELECT t.id, t.business_name, t.status FROM users u
       JOIN memberships m ON m.user_id = u.id AND m.role = 'owner' AND m.status = 'active'
       JOIN tenants t ON t.id = m.tenant_id
      WHERE u.email = $1 ORDER BY m.created_at LIMIT 1`, [email]);
  return rows[0] || null;
}

const onEmail = (code, message) => conflict(code, message, { ownerEmail: message });

async function addToList(db, auth, tenantId, businessName, summary) {
  const added = await repo.insertSubcontractor(db, auth.tenantId, auth.userId, tenantId);
  if (added) {
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'subcontractor', action: 'create', entityId: tenantId,
      summary: `${summary} ${businessName}`, after: { businessName } });
  }
  return added;
}

async function linkExisting(auth, business) {
  if (business.id === auth.tenantId) throw onEmail('OWN_BUSINESS', 'This email belongs to your own business.');
  if (business.status === 'suspended') throw onEmail('CONTRACTOR_NOT_ACTIVE', 'This business is on Buildora, but its account is not active.');
  await withTransaction((db) => addToList(db, auth, business.id, business.business_name, 'Added subcontractor'));
  const subcontractor = await get(auth, business.id);
  if (subcontractor.status === 'expired') {
    throw onEmail('SUBCONTRACTOR_EXPIRED', `You expired ${business.business_name}. Open it under Expired and un-expire it first.`);
  }
  return { subcontractor, alreadyOnBuildora: true, invitation: null };
}

export async function invite(auth, input) {
  if (!(await mayInvite(auth.tenantId))) {
    throw new AppError(403, 'INVITES_OFF', 'Your business cannot invite new businesses yet. Ask Buildora to switch it on.');
  }
  const existing = await businessOwnedBy(input.ownerEmail);
  if (existing) return linkExisting(auth, existing);

  const temporaryPassword = chooseTempPassword(undefined);
  const passwordHash = await hashPassword(temporaryPassword);
  const id = await withTransaction(async (db) => {
    const { tenantId } = await insertTenant(db, input, { passwordHash, status: 'pending', createdBy: auth.userId, invitedByTenantId: auth.tenantId });
    await addToList(db, auth, tenantId, input.businessName, 'Invited subcontractor');
    return tenantId;
  });
  const invitation = await buildInvitation({
    roleKey: 'invited_subcontractor',
    person: { fullName: input.ownerFullName, email: input.ownerEmail, phone: input.ownerPhone },
    businessName: input.businessName,
    temporaryPassword,
    sender: await senderFor(auth),
  });
  return { subcontractor: await get(auth, id), alreadyOnBuildora: false, invitation };
}
