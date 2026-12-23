// Finding contractors and keeping a list of subcontractors (5.1, CT-06, CT-09).
// "Subcontractor" is only how one contractor sees another: nothing here changes the other business's account.
import { withTransaction } from '../../db/pool.js';
import { conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { nextPage } from '../../lib/paging.js';
import { complianceFor } from './documents.service.js';
import * as repo from './subcontractors.repository.js';

const profileView = (r) => ({ id: r.id, businessName: r.business_name, trades: r.trades, suburb: r.suburb, state: r.state, rating: r.rating, ratingCount: r.rating_count });

const subcontractorView = (r) => ({
  ...profileView(r),
  status: r.status,
  expiredReason: r.expired_reason,
  notes: r.notes,
  // active, pending (not activated yet) or suspended: decided by the Platform Admin, not by this contractor
  accountStatus: r.account_status,
  addedAt: r.created_at,
});

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'subcontractor', ...entry });

export async function directory(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listDirectory(auth.tenantId, filters), filters.limit);
  return { items: rows.map((r) => ({ ...profileView(r), listStatus: r.list_status })), hasMore };
}

export async function contractor(auth, id) {
  const row = await repo.findInDirectory(auth.tenantId, id);
  if (!row) throw errors.notFound('Contractor');
  return profileView(row);
}

export async function trades(auth) {
  return { items: await repo.countByTrade(auth.tenantId) };
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listSubcontractors(auth.tenantId, filters), filters.limit);
  const compliance = await complianceFor(auth.tenantId, rows.map((r) => r.id));
  return { items: rows.map((r) => ({ ...subcontractorView(r), documentsOk: compliance.get(r.id).ok })), hasMore };
}

async function find(auth, id, ...rest) {
  const row = await repo.findSubcontractor(auth.tenantId, id, ...rest);
  if (!row) throw errors.notFound('Subcontractor');
  return subcontractorView(row);
}

export const get = (auth, id) => find(auth, id);

// Adding twice changes nothing, so a double tap is safe
export async function add(auth, contractorId) {
  return withTransaction(async (db) => {
    if (!(await repo.isInDirectory(db, auth.tenantId, contractorId))) throw errors.notFound('Contractor');
    const added = await repo.insertSubcontractor(db, auth.tenantId, auth.userId, contractorId);
    const sub = await find(auth, contractorId, db);
    if (!added && sub.status === 'expired') {
      throw conflict('SUBCONTRACTOR_EXPIRED', `You expired ${sub.businessName}. Open it under Expired and un-expire it first.`);
    }
    if (added) await audit(db, auth, { action: 'create', entityId: contractorId, summary: `Added subcontractor ${sub.businessName}`, after: { businessName: sub.businessName } });
    return sub;
  });
}

async function change(auth, id, summary, isSame, write) {
  return withTransaction(async (db) => {
    const before = await find(auth, id, db, { lock: true });
    if (isSame(before)) return before;
    await write(db);
    const after = await find(auth, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `${summary} ${before.businessName}`, before, after });
    return after;
  });
}

export const saveNotes = (auth, id, notes) =>
  change(auth, id, 'Changed the notes about', (s) => s.notes === notes, (db) => repo.setNotes(db, auth.tenantId, id, notes));

export const expire = (auth, id, reason) =>
  change(auth, id, 'Expired subcontractor', (s) => s.status === 'expired', (db) => repo.setStatus(db, auth.tenantId, id, 'expired', reason));

export const unexpire = (auth, id) =>
  change(auth, id, 'Un-expired subcontractor', (s) => s.status === 'active', (db) => repo.setStatus(db, auth.tenantId, id, 'active'));
