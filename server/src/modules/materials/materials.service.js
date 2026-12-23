import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { nextPage } from '../../lib/paging.js';
import { withTransaction } from '../../db/pool.js';
import { storage } from '../../lib/storage.js';
import * as repo from './materials.repository.js';
import { recordLibraryPrice } from './prices.service.js';

export function materialView(r, pictureUrl = null) {
  return {
    id: r.id,
    name: r.name,
    categoryId: r.category_id,
    categoryName: r.category_name,
    itemTypeId: r.item_type_id,
    itemTypeName: r.item_type_name,
    unit: r.unit,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    dimensions: r.dimensions,
    specification: r.specification,
    unitPrice: r.unit_price, // text such as "7.80", exactly as stored
    priceIncludesGst: r.price_includes_gst,
    notes: r.notes,
    status: r.status,
    pictureUrl,
  };
}

// Asks storage for every picture address in one call, not one call per material.
// If storage is down the library still opens, just without pictures.
async function withPictures(rows) {
  let urls = new Map();
  try {
    urls = await storage.signedUrls(rows.map((r) => r.picture_path).filter(Boolean));
  } catch (err) {
    console.error(`Material pictures: ${err.message}`);
  }
  return rows.map((r) => materialView(r, urls.get(r.picture_path) ?? null));
}

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'material', ...entry });

function duplicateName(err) {
  if (err.code === '23505' && err.constraint === 'materials_name_uq') {
    const message = 'You already have a material with this name. Check your archived materials too.';
    return conflict('MATERIAL_EXISTS', message, { name: message });
  }
  return err;
}

// A new link must be to an active record of this business. One the material already had may stay.
async function checkLinks(db, auth, input, before = {}) {
  const links = [
    ['categoryId', 'category', 'Choose a category from your list'],
    ['itemTypeId', 'itemType', 'Choose an item type from your list'],
    ['supplierId', 'supplier', 'Choose a supplier from your list'],
  ];
  const fields = {};
  for (const [key, kind, message] of links) {
    if (!input[key] || input[key] === before[key]) continue;
    if (!(await repo.isActiveLink(db, auth.tenantId, kind, input[key]))) fields[key] = message;
  }
  if (Object.keys(fields).length) throw errors.validation(fields);
}

async function lockMaterial(db, auth, id) {
  const row = await repo.lockMaterial(db, auth.tenantId, id);
  if (!row) throw errors.notFound('Material');
  return materialView(row);
}

const read = async (db, auth, id) => materialView(await repo.findMaterial(auth.tenantId, id, db));

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listMaterials(auth.tenantId, filters), filters.limit);
  return { items: filters.pictures ? await withPictures(rows) : rows.map((r) => materialView(r)), hasMore };
}

export async function get(auth, id) {
  const row = await repo.findMaterial(auth.tenantId, id);
  if (!row) throw errors.notFound('Material');
  return (await withPictures([row]))[0];
}

export async function create(auth, input) {
  try {
    const newId = await withTransaction(async (db) => {
      await checkLinks(db, auth, input);
      const id = await repo.insertMaterial(db, auth.tenantId, auth.userId, input);
      await recordLibraryPrice(db, auth, null, await read(db, auth, id));
      await audit(db, auth, { action: 'create', entityId: id, summary: `Added material ${input.name}`, after: input });
      return id;
    });
    return await get(auth, newId);
  } catch (err) {
    throw duplicateName(err);
  }
}

export async function update(auth, id, input) {
  try {
    await withTransaction(async (db) => {
      const before = await lockMaterial(db, auth, id);
      await checkLinks(db, auth, input, before);
      await repo.updateMaterial(db, auth.tenantId, id, input);
      const after = await read(db, auth, id);
      await recordLibraryPrice(db, auth, before, after);
      await audit(db, auth, { action: 'update', entityId: id, summary: `Changed material ${before.name}`, before, after });
    });
    return await get(auth, id);
  } catch (err) {
    throw duplicateName(err);
  }
}

export async function setStatus(auth, id, status) {
  await withTransaction(async (db) => {
    const before = await lockMaterial(db, auth, id);
    if (before.status === status) return;
    if (status === 'active') {
      const ready = (await repo.isActiveLink(db, auth.tenantId, 'category', before.categoryId))
        && (await repo.isActiveLink(db, auth.tenantId, 'itemType', before.itemTypeId));
      if (!ready) throw businessRule('LINK_ARCHIVED', 'Its category or item type is archived. Restore that first, or choose another and save.');
    }
    await repo.setStatus(db, auth.tenantId, id, status);
    await audit(db, auth, { action: 'update', entityId: id, before: { status: before.status }, after: { status },
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} material ${before.name}` });
  });
  return get(auth, id);
}
