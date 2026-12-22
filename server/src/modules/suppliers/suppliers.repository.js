// Suppliers of one tenant (A7, E1, E12). Every query filters by tenant_id.
import { query } from '../../db/pool.js';

export async function listSuppliers(tenantId, { q, status, limit, offset }) {
  const params = [tenantId, status];
  let where = 'tenant_id = $1 AND status = $2';
  if (q) {
    // Escape % and _ so they are searched as normal characters
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', business_name, contact_name, business_type, products, email::text)) LIKE $3`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(`SELECT * FROM suppliers WHERE ${where} ORDER BY lower(business_name), id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findSupplier(tenantId, id, db = { query }, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM suppliers WHERE tenant_id = $1 AND id = $2${lock ? ' FOR UPDATE' : ''}`,
    [tenantId, id],
  );
  return rows[0] || null;
}

const values = (s) => [s.businessName, s.contactName, s.businessType, s.products, s.email, s.phone, s.abn, s.address, s.notes];

export async function insertSupplier(db, tenantId, userId, supplier) {
  const { rows } = await db.query(
    `INSERT INTO suppliers (tenant_id, created_by, business_name, contact_name, business_type, products, email, phone, abn, address, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [tenantId, userId, ...values(supplier)],
  );
  return rows[0];
}

export async function updateSupplier(db, tenantId, id, supplier) {
  const { rows } = await db.query(
    `UPDATE suppliers
        SET business_name = $3, contact_name = $4, business_type = $5, products = $6, email = $7,
            phone = $8, abn = $9, address = $10, notes = $11
      WHERE tenant_id = $1 AND id = $2 RETURNING *`,
    [tenantId, id, ...values(supplier)],
  );
  return rows[0];
}

export async function setStatus(db, tenantId, id, status) {
  const { rows } = await db.query(
    'UPDATE suppliers SET status = $3 WHERE tenant_id = $1 AND id = $2 RETURNING *',
    [tenantId, id, status],
  );
  return rows[0];
}
