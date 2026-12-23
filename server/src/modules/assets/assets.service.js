// The asset register (G1): what the business owns. Bookings and check-outs build on it.
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { nextPage } from '../../lib/paging.js';
import { withTransaction } from '../../db/pool.js';
import * as repo from './assets.repository.js';

export const assetNumberText = (n) => `A-${String(n).padStart(3, '0')}`;

export function assetView(r) {
  return {
    id: r.id,
    number: assetNumberText(r.asset_number),
    name: r.name,
    category: r.category,
    makeModel: r.make_model,
    serialNumber: r.serial_number,
    purchasedOn: r.purchased_on,
    purchasePrice: r.purchase_price,
    keptAt: r.kept_at,
    notes: r.notes,
    status: r.status,
  };
}

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'asset', ...entry });

// The unique index is the final judge, so two people saving at once cannot add one machine twice
function duplicateSerial(err) {
  if (err.code === '23505' && err.constraint === 'assets_serial_uq') {
    const message = 'You already have an asset with this serial number. Check your archived assets too.';
    return conflict('ASSET_EXISTS', message, { serialNumber: message });
  }
  return err;
}

async function lockAsset(db, auth, id) {
  const asset = await repo.findAsset(auth.tenantId, id, db, { lock: true });
  if (!asset) throw errors.notFound('Asset');
  return asset;
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listAssets(auth.tenantId, { ...filters, today: todayLocal() }), filters.limit);
  return { items: rows.map((r) => ({ ...assetView(r), bookedFor: r.project_name && { projectName: r.project_name, until: r.booked_until } })), hasMore };
}

export async function get(auth, id) {
  const asset = await repo.findAsset(auth.tenantId, id);
  if (!asset) throw errors.notFound('Asset');
  return assetView(asset);
}

export async function create(auth, input) {
  try {
    return await withTransaction(async (db) => {
      const number = await repo.nextAssetNumber(db, auth.tenantId);
      const asset = assetView(await repo.insertAsset(db, auth.tenantId, auth.userId, number, input));
      await audit(db, auth, { action: 'create', entityId: asset.id, summary: `Added asset ${asset.number} ${asset.name}`, after: input });
      return asset;
    });
  } catch (err) {
    throw duplicateSerial(err);
  }
}

export async function update(auth, id, input) {
  try {
    return await withTransaction(async (db) => {
      const before = assetView(await lockAsset(db, auth, id));
      const after = assetView(await repo.updateAsset(db, auth.tenantId, id, input));
      await audit(db, auth, { action: 'update', entityId: id, summary: `Changed asset ${before.number} ${before.name}`, before, after });
      return after;
    });
  } catch (err) {
    throw duplicateSerial(err);
  }
}

// Archiving twice changes nothing, so a double tap is safe
export async function setStatus(auth, id, status) {
  return withTransaction(async (db) => {
    const before = assetView(await lockAsset(db, auth, id));
    if (before.status === status) return before;
    if (status === 'archived' && (await repo.hasOpenBooking(db, id, todayLocal()))) {
      throw businessRule('ASSET_BOOKED', 'This asset is still booked. Cancel its bookings before you archive it.');
    }
    if (status === 'archived' && (await repo.isOut(db, id))) throw businessRule('ASSET_OUT', 'This asset is still checked out. Check it in before you archive it.');
    const after = assetView(await repo.setStatus(db, auth.tenantId, id, status));
    await audit(db, auth, {
      action: 'update', entityId: id, before, after,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} asset ${before.number} ${before.name}`,
    });
    return after;
  });
}
