// The material library of one tenant (E3). Every query filters by tenant_id.
import { query } from '../../db/pool.js';

const SELECT = `
  SELECT m.*, c.name AS category_name, t.name AS item_type_name, t.unit, s.business_name AS supplier_name,
         f.storage_path AS picture_path
    FROM materials m
    JOIN material_categories c ON c.tenant_id = m.tenant_id AND c.id = m.category_id
    JOIN item_types t ON t.tenant_id = m.tenant_id AND t.id = m.item_type_id
    LEFT JOIN suppliers s ON s.tenant_id = m.tenant_id AND s.id = m.supplier_id
    LEFT JOIN files f ON f.tenant_id = m.tenant_id AND f.id = m.picture_file_id AND f.status = 'ready' AND f.deleted_at IS NULL`;

export async function listMaterials(tenantId, { q, status, categoryId, supplierId, limit, offset }) {
  const params = [tenantId, status];
  let where = 'm.tenant_id = $1 AND m.status = $2';
  if (q) {
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', m.name, m.dimensions, m.specification, c.name, s.business_name)) LIKE $${params.length}`;
  }
  if (categoryId) {
    // The chosen category and everything under it
    params.push(categoryId);
    where += ` AND m.category_id IN (
      WITH RECURSIVE sub AS (
        SELECT id FROM material_categories WHERE tenant_id = $1 AND id = $${params.length}
        UNION ALL
        SELECT k.id FROM material_categories k JOIN sub ON k.parent_id = sub.id WHERE k.tenant_id = $1
      ) SELECT id FROM sub)`;
  }
  if (supplierId) {
    params.push(supplierId);
    where += ` AND m.supplier_id = $${params.length}`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY lower(m.name), m.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findMaterial(tenantId, id, db = { query }) {
  const { rows } = await db.query(`${SELECT} WHERE m.tenant_id = $1 AND m.id = $2`, [tenantId, id]);
  return rows[0] || null;
}

export async function lockMaterial(db, tenantId, id) {
  await db.query('SELECT 1 FROM materials WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
  return findMaterial(tenantId, id, db);
}

// Is this record in this business and still active? FOR SHARE stops it being archived until we have saved.
const LINK_TABLES = { category: 'material_categories', itemType: 'item_types', supplier: 'suppliers' };
export async function isActiveLink(db, tenantId, kind, id) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM ${LINK_TABLES[kind]} WHERE tenant_id = $1 AND id = $2 AND status = 'active' FOR SHARE`,
    [tenantId, id],
  );
  return rowCount > 0;
}

const values = (m) => [m.name, m.categoryId, m.itemTypeId, m.supplierId, m.dimensions, m.specification, m.unitPrice, m.priceIncludesGst, m.notes];

export async function insertMaterial(db, tenantId, userId, material) {
  const { rows } = await db.query(
    `INSERT INTO materials (tenant_id, created_by, name, category_id, item_type_id, supplier_id, dimensions, specification, unit_price, price_includes_gst, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
    [tenantId, userId, ...values(material)],
  );
  return rows[0].id;
}

export async function updateMaterial(db, tenantId, id, material) {
  await db.query(
    `UPDATE materials
        SET name = $3, category_id = $4, item_type_id = $5, supplier_id = $6, dimensions = $7,
            specification = $8, unit_price = $9, price_includes_gst = $10, notes = $11
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, ...values(material)],
  );
}

export async function setStatus(db, tenantId, id, status) {
  await db.query('UPDATE materials SET status = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, status]);
}
