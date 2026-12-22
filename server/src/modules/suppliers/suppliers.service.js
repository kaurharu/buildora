import { conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { nextPage } from '../../lib/paging.js';
import { withTransaction } from '../../db/pool.js';
import * as repo from './suppliers.repository.js';

export function supplierView(r) {
  return {
    id: r.id,
    businessName: r.business_name,
    contactName: r.contact_name,
    businessType: r.business_type,
    products: r.products,
    email: r.email,
    phone: r.phone,
    abn: r.abn,
    address: r.address,
    notes: r.notes,
    status: r.status,
    createdAt: r.created_at,
  };
}

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'supplier', ...entry });

// The unique index is the final judge, so two people saving at once cannot create a duplicate
function duplicateName(err) {
  if (err.code === '23505' && err.constraint === 'suppliers_name_uq') {
    const message = 'You already have a supplier with this name. Check your archived suppliers too.';
    return conflict('SUPPLIER_EXISTS', message, { businessName: message });
  }
  return err;
}

async function lockSupplier(db, auth, id) {
  const supplier = await repo.findSupplier(auth.tenantId, id, db, { lock: true });
  if (!supplier) throw errors.notFound('Supplier');
  return supplier;
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listSuppliers(auth.tenantId, filters), filters.limit);
  return { items: rows.map(supplierView), hasMore };
}

export async function get(auth, id) {
  const supplier = await repo.findSupplier(auth.tenantId, id);
  if (!supplier) throw errors.notFound('Supplier');
  return supplierView(supplier);
}

export async function create(auth, input) {
  try {
    return await withTransaction(async (db) => {
      const supplier = supplierView(await repo.insertSupplier(db, auth.tenantId, auth.userId, input));
      await audit(db, auth, { action: 'create', entityId: supplier.id, summary: `Added supplier ${supplier.businessName}`, after: input });
      return supplier;
    });
  } catch (err) {
    throw duplicateName(err);
  }
}

export async function update(auth, id, input) {
  try {
    return await withTransaction(async (db) => {
      const before = supplierView(await lockSupplier(db, auth, id));
      const after = supplierView(await repo.updateSupplier(db, auth.tenantId, id, input));
      await audit(db, auth, { action: 'update', entityId: id, summary: `Changed supplier ${before.businessName}`, before, after });
      return after;
    });
  } catch (err) {
    throw duplicateName(err);
  }
}

// Archiving twice changes nothing, so a double tap is safe
export async function setStatus(auth, id, status) {
  return withTransaction(async (db) => {
    const before = supplierView(await lockSupplier(db, auth, id));
    if (before.status === status) return before;
    const after = supplierView(await repo.setStatus(db, auth.tenantId, id, status));
    await audit(db, auth, {
      action: 'update', entityId: id, before, after,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} supplier ${before.businessName}`,
    });
    return after;
  });
}
