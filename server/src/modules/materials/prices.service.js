// Supplier prices over time (E10): what each supplier asked, and a benchmark before ordering.
// Every price is compared without GST and per the same unit, otherwise 11.00 incl. and 10.00 excl. look different.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { gstRateAt } from '../../lib/gst.js';
import * as repo from './materials.repository.js';

const HISTORY_LIMIT = 100;
const localDay = (moment) => `(${moment} AT TIME ZONE '${env.timeZone}')::date`;
const SENT_AT = 'coalesce(o.sent_at, o.created_at)';
const exGst = (rate) => `round(CASE WHEN price_includes_gst THEN unit_price / (1 + ${rate} / 100) ELSE unit_price END, 4)`;

// All known prices of a business ($1). Drafts are left out: nobody has asked the supplier for them yet.
const POINTS = `
  SELECT x.*, ${exGst('x.gst_rate')} AS price
    FROM (
      SELECT i.id, 'order' AS source, i.material_id, o.supplier_id, ${localDay(SENT_AT)} AS day, i.unit, i.unit_price, i.price_includes_gst,
             ${gstRateAt(SENT_AT)} AS gst_rate, ${SENT_AT} AS known_at, o.id AS order_id, o.order_number, NULL AS note
        FROM order_items i JOIN orders o ON o.tenant_id = i.tenant_id AND o.id = i.order_id
       WHERE i.tenant_id = $1 AND o.status <> 'draft' AND i.unit_price IS NOT NULL
      UNION ALL
      SELECT p.id, p.source, p.material_id, p.supplier_id, p.day, p.unit, p.unit_price, p.price_includes_gst,
             tax_setting('gst_rate', p.day), p.created_at, NULL, NULL, p.note
        FROM material_prices p WHERE p.tenant_id = $1
    ) x`;

// Usual: the average price in the orders of the last 12 months.
// Offers: the newest price of every active supplier in that time, cheapest first.
export async function benchmarks(auth, materialId = null) {
  const { rows } = await query(
    `WITH points AS (
       SELECT p.*, s.business_name
         FROM (${POINTS}) p
         JOIN materials m ON m.tenant_id = $1 AND m.id = p.material_id
         JOIN item_types t ON t.tenant_id = $1 AND t.id = m.item_type_id AND t.unit = p.unit
         LEFT JOIN suppliers s ON s.tenant_id = $1 AND s.id = p.supplier_id AND s.status = 'active'
        WHERE p.day > ${localDay('now()')} - interval '12 months' AND ($2::uuid IS NULL OR p.material_id = $2)
     ), usual AS (
       SELECT material_id, round(avg(price), 4)::text AS price, count(*)::int AS orders FROM points WHERE source = 'order' GROUP BY material_id
     ), latest AS (
       SELECT DISTINCT ON (material_id, supplier_id) * FROM points WHERE business_name IS NOT NULL
        ORDER BY material_id, supplier_id, day DESC, known_at DESC
     ), offers AS (
       SELECT material_id, json_agg(json_build_object('supplierId', supplier_id, 'supplierName', business_name, 'price', price::text, 'day', day, 'source', source)
                                    ORDER BY price, day DESC) AS list
         FROM latest GROUP BY material_id
     )
     SELECT coalesce(u.material_id, o.material_id) AS id, u.price, u.orders, o.list
       FROM usual u FULL JOIN offers o ON o.material_id = u.material_id`,
    [auth.tenantId, materialId],
  );
  return rows.map((r) => ({ materialId: r.id, usual: r.price === null ? null : { price: r.price, orders: r.orders }, offers: r.list ?? [] }));
}

export async function history(auth, materialId) {
  if (!(await repo.findMaterial(auth.tenantId, materialId))) throw errors.notFound('Material');
  const [{ rows }, [benchmark]] = await Promise.all([
    query(
      `SELECT p.*, s.business_name FROM (${POINTS}) p
         LEFT JOIN suppliers s ON s.tenant_id = $1 AND s.id = p.supplier_id
        WHERE p.material_id = $2 ORDER BY p.day DESC, p.known_at DESC, p.id LIMIT ${HISTORY_LIMIT}`,
      [auth.tenantId, materialId],
    ),
    benchmarks(auth, materialId),
  ]);
  return {
    usual: benchmark?.usual ?? null,
    offers: benchmark?.offers ?? [],
    items: rows.map((r) => ({
      id: r.id, source: r.source, day: r.day, supplierName: r.business_name, price: r.price, unit: r.unit,
      orderId: r.order_id, orderNumber: r.order_number && `PO-${String(r.order_number).padStart(4, '0')}`, note: r.note,
    })),
  };
}

// Called inside the save of a material, so the price and its history can never disagree
export async function recordLibraryPrice(db, auth, before, after) {
  const same = before && ['unitPrice', 'priceIncludesGst', 'supplierId', 'unit'].every((k) => before[k] === after[k]);
  if (same || after.unitPrice === null) return;
  await insert(db, auth, after, { ...after, source: 'library' });
}

async function insert(db, auth, material, p) {
  await db.query(
    `INSERT INTO material_prices (tenant_id, material_id, supplier_id, source, day, unit, unit_price, price_includes_gst, note, created_by)
     VALUES ($1, $2, $3, $4, coalesce($5::date, ${localDay('now()')}), $6, $7, $8, $9, $10)`,
    [auth.tenantId, material.id, p.supplierId, p.source, p.day ?? null, material.unit, p.unitPrice, p.priceIncludesGst, p.source === 'quote' ? p.note : null, auth.userId],
  );
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'material', ...entry });

export async function addQuote(auth, materialId, input) {
  await withTransaction(async (db) => {
    const row = await repo.lockMaterial(db, auth.tenantId, materialId);
    if (!row) throw errors.notFound('Material');
    if (!(await repo.isActiveLink(db, auth.tenantId, 'supplier', input.supplierId))) throw errors.validation({ supplierId: 'Choose a supplier from your list' });
    await insert(db, auth, row, { ...input, source: 'quote' });
    await audit(db, auth, { action: 'update', entityId: materialId, summary: `Added a supplier price for ${row.name}`, after: input });
  });
  return history(auth, materialId);
}

// Only a price somebody typed can go. Orders and the library speak for themselves.
export async function removeQuote(auth, materialId, id) {
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `DELETE FROM material_prices p USING materials m
        WHERE p.tenant_id = $1 AND p.material_id = $2 AND p.id = $3 AND p.source = 'quote' AND m.tenant_id = p.tenant_id AND m.id = p.material_id
        RETURNING m.name, p.supplier_id, p.day, p.unit_price`, [auth.tenantId, materialId, id]);
    if (!rows[0]) throw errors.notFound('Price');
    const { name, ...before } = rows[0];
    await audit(db, auth, { action: 'delete', entityId: materialId, summary: `Deleted a supplier price of ${name}`, before });
  });
  return history(auth, materialId);
}
