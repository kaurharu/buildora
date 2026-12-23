// Assets of one tenant (G1). Every query filters by tenant_id.
import { query } from '../../db/pool.js';

// With the project that has each machine today
export async function listAssets(tenantId, { q, status, category, today, limit, offset }) {
  const params = [tenantId, status, today];
  let where = 'a.tenant_id = $1 AND a.status = $2';
  if (category) {
    params.push(category);
    where += ` AND category = $${params.length}`;
  }
  if (q) {
    // Escape % and _ so they are searched as normal characters
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', 'A-' || lpad(asset_number::text, greatest(3, length(asset_number::text)), '0'), a.name, make_model, serial_number, kept_at)) LIKE $${params.length}`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(
    `SELECT a.*, b.project_name, b.booked_until
       FROM assets a
       LEFT JOIN LATERAL (
         SELECT p.name AS project_name, k.last_day AS booked_until
           FROM asset_bookings k JOIN projects p ON p.id = k.project_id
          WHERE k.asset_id = a.id AND $3::date BETWEEN k.first_day AND k.last_day) b ON true
      WHERE ${where} ORDER BY a.asset_number LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return rows;
}

export async function findAsset(tenantId, id, db = { query }, { lock = false } = {}) {
  const { rows } = await db.query(`SELECT * FROM assets WHERE tenant_id = $1 AND id = $2${lock ? ' FOR UPDATE' : ''}`, [tenantId, id]);
  return rows[0] || null;
}

// Updating the business's counter locks its row until we commit, so two people can never get the same number
export async function nextAssetNumber(db, tenantId) {
  const { rows } = await db.query(
    'UPDATE tenants SET last_asset_number = last_asset_number + 1 WHERE id = $1 RETURNING last_asset_number',
    [tenantId],
  );
  return rows[0].last_asset_number;
}

const values = (a) => [a.name, a.category, a.makeModel, a.serialNumber, a.purchasedOn, a.purchasePrice, a.keptAt, a.notes];

export async function insertAsset(db, tenantId, userId, number, asset) {
  const { rows } = await db.query(
    `INSERT INTO assets (tenant_id, created_by, asset_number, name, category, make_model, serial_number, purchased_on, purchase_price, kept_at, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [tenantId, userId, number, ...values(asset)],
  );
  return rows[0];
}

export async function updateAsset(db, tenantId, id, asset) {
  const { rows } = await db.query(
    `UPDATE assets
        SET name = $3, category = $4, make_model = $5, serial_number = $6, purchased_on = $7, purchase_price = $8, kept_at = $9, notes = $10
      WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [tenantId, id, ...values(asset)],
  );
  return rows[0];
}

export async function hasOpenBooking(db, assetId, today) {
  const { rowCount } = await db.query('SELECT 1 FROM asset_bookings WHERE asset_id = $1 AND last_day >= $2 LIMIT 1', [assetId, today]);
  return rowCount > 0;
}

export async function isOut(db, assetId) {
  const { rowCount } = await db.query(`SELECT 1 FROM asset_checkouts WHERE asset_id = $1 AND status IN ('preparing', 'out')`, [assetId]);
  return rowCount > 0;
}

export async function setStatus(db, tenantId, id, status) {
  const { rows } = await db.query('UPDATE assets SET status = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *', [tenantId, id, status]);
  return rows[0];
}
