// A business's own material categories (a tree) and item types (each with a unit)
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { query, withTransaction } from '../../db/pool.js';

const PATH_SEPARATOR = ' › ';
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });

function duplicateName(err) {
  if (err.code !== '23505') return err;
  const message = 'This name is already used. Check the archived ones too.';
  return conflict('NAME_TAKEN', message, { name: message });
}

async function saving(fn) {
  try {
    return await withTransaction(fn);
  } catch (err) {
    throw duplicateName(err);
  }
}

// ---------- Categories ----------

// Recursive query: start at the top level, then keep adding the children of what was found.
// sort_path keeps every sub-category directly under its parent.
export async function listCategories(auth) {
  const { rows } = await query(
    `WITH RECURSIVE tree AS (
       SELECT id, parent_id, name, status, 0 AS depth, ARRAY[name] AS path, ARRAY[lower(name)] AS sort_path
         FROM material_categories WHERE tenant_id = $1 AND parent_id IS NULL
       UNION ALL
       SELECT c.id, c.parent_id, c.name, c.status, t.depth + 1, t.path || c.name, t.sort_path || lower(c.name)
         FROM material_categories c JOIN tree t ON c.parent_id = t.id
        WHERE c.tenant_id = $1
     )
     SELECT * FROM tree ORDER BY sort_path`,
    [auth.tenantId],
  );
  return {
    items: rows.map((r) => ({
      id: r.id, parentId: r.parent_id, name: r.name, status: r.status, depth: r.depth, path: r.path.join(PATH_SEPARATOR),
    })),
  };
}

async function lockRow(db, auth, table, id, what) {
  const { rows } = await db.query(`SELECT * FROM ${table} WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [auth.tenantId, id]);
  if (!rows[0]) throw errors.notFound(what);
  return rows[0];
}

export async function createCategory(auth, { name, parentId }) {
  await saving(async (db) => {
    if (parentId) {
      const parent = await lockRow(db, auth, 'material_categories', parentId, 'Category');
      if (parent.status !== 'active') throw businessRule('CATEGORY_ARCHIVED', 'Restore the parent category first.');
    }
    const { rows } = await db.query(
      'INSERT INTO material_categories (tenant_id, parent_id, name, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [auth.tenantId, parentId, name, auth.userId],
    );
    await audit(db, auth, { action: 'create', entityType: 'material_category', entityId: rows[0].id, summary: `Added material category ${name}`, after: { name, parentId } });
  });
  return listCategories(auth);
}

export async function renameCategory(auth, id, { name }) {
  await saving(async (db) => {
    const before = await lockRow(db, auth, 'material_categories', id, 'Category');
    await db.query('UPDATE material_categories SET name = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, name]);
    await audit(db, auth, { action: 'update', entityType: 'material_category', entityId: id, summary: `Renamed material category ${before.name}`, before: { name: before.name }, after: { name } });
  });
  return listCategories(auth);
}

export async function setCategoryStatus(auth, id, status) {
  await withTransaction(async (db) => {
    const row = await lockRow(db, auth, 'material_categories', id, 'Category');
    if (row.status === status) return;
    if (status === 'archived') {
      const { rows } = await db.query(
        `SELECT EXISTS (SELECT 1 FROM material_categories WHERE tenant_id = $1 AND parent_id = $2 AND status = 'active')
             OR EXISTS (SELECT 1 FROM materials WHERE tenant_id = $1 AND category_id = $2 AND status = 'active') AS in_use`,
        [auth.tenantId, id],
      );
      if (rows[0].in_use) throw businessRule('CATEGORY_IN_USE', 'Move or archive its materials and sub-categories first.');
    } else if (row.parent_id) {
      const parent = await lockRow(db, auth, 'material_categories', row.parent_id, 'Category');
      if (parent.status !== 'active') throw businessRule('CATEGORY_ARCHIVED', 'Restore the parent category first.');
    }
    await db.query('UPDATE material_categories SET status = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, status]);
    await audit(db, auth, { action: 'update', entityType: 'material_category', entityId: id,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} material category ${row.name}`, before: { status: row.status }, after: { status } });
  });
  return listCategories(auth);
}

// ---------- Item types ----------

export async function listItemTypes(auth) {
  const { rows } = await query('SELECT id, name, unit, status FROM item_types WHERE tenant_id = $1 ORDER BY lower(name)', [auth.tenantId]);
  return { items: rows };
}

export async function createItemType(auth, { name, unit }) {
  await saving(async (db) => {
    const { rows } = await db.query(
      'INSERT INTO item_types (tenant_id, name, unit, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [auth.tenantId, name, unit, auth.userId],
    );
    await audit(db, auth, { action: 'create', entityType: 'item_type', entityId: rows[0].id, summary: `Added item type ${name} (${unit})`, after: { name, unit } });
  });
  return listItemTypes(auth);
}

export async function updateItemType(auth, id, { name, unit }) {
  await saving(async (db) => {
    const before = await lockRow(db, auth, 'item_types', id, 'Item type');
    // A price is "per unit", so changing the unit under existing prices would make them wrong
    if (unit !== before.unit) {
      const { rowCount } = await db.query('SELECT 1 FROM materials WHERE tenant_id = $1 AND item_type_id = $2 LIMIT 1', [auth.tenantId, id]);
      if (rowCount) throw businessRule('UNIT_IN_USE', `Materials are already priced per ${before.unit}. Add a new item type for ${unit} instead.`);
    }
    await db.query('UPDATE item_types SET name = $3, unit = $4 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, name, unit]);
    await audit(db, auth, { action: 'update', entityType: 'item_type', entityId: id, summary: `Changed item type ${before.name}`,
      before: { name: before.name, unit: before.unit }, after: { name, unit } });
  });
  return listItemTypes(auth);
}

export async function setItemTypeStatus(auth, id, status) {
  await withTransaction(async (db) => {
    const row = await lockRow(db, auth, 'item_types', id, 'Item type');
    if (row.status === status) return;
    if (status === 'archived') {
      const { rowCount } = await db.query(`SELECT 1 FROM materials WHERE tenant_id = $1 AND item_type_id = $2 AND status = 'active' LIMIT 1`, [auth.tenantId, id]);
      if (rowCount) throw businessRule('ITEM_TYPE_IN_USE', 'Move or archive the materials that use it first.');
    }
    await db.query('UPDATE item_types SET status = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, status]);
    await audit(db, auth, { action: 'update', entityType: 'item_type', entityId: id,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} item type ${row.name}`, before: { status: row.status }, after: { status } });
  });
  return listItemTypes(auth);
}
