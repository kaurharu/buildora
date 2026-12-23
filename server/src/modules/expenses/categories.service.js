// Expense categories of one business (3.23, CT-05). Every change answers with the fresh list.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { conflict, errors } from '../../lib/errors.js';

const STARTER = ['Materials', 'Tools', 'Equipment hire', 'Fuel', 'Parking and tolls', 'Safety gear'];
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'expense_category', ...entry });

export async function list(auth) {
  const [{ rows: items }, { rows: costCodes }] = await Promise.all([
    query(
      `SELECT c.id, c.name, c.status, c.cost_code_id AS "costCodeId", k.code || ' ' || k.name AS "costCode"
         FROM expense_categories c LEFT JOIN cost_codes k ON k.id = c.cost_code_id WHERE c.tenant_id = $1 ORDER BY lower(c.name)`, [auth.tenantId]),
    query(`SELECT id, code || ' ' || name AS name FROM cost_codes WHERE tenant_id = $1 AND status = 'active' ORDER BY code`, [auth.tenantId]),
  ]);
  return { items, costCodes };
}

async function saving(auth, costCodeId, fn) {
  try {
    await withTransaction(async (db) => {
      if (costCodeId) {
        const { rowCount } = await db.query('SELECT 1 FROM cost_codes WHERE tenant_id = $1 AND id = $2', [auth.tenantId, costCodeId]);
        if (!rowCount) throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
      }
      await fn(db);
    });
  } catch (err) {
    if (err.code !== '23505' || err.constraint !== 'expense_categories_name_uq') throw err;
    const message = 'You already have this category. Check the archived ones too.';
    throw conflict('NAME_TAKEN', message, { name: message });
  }
  return list(auth);
}

async function lockCategory(db, auth, id) {
  const { rows: [category] } = await db.query('SELECT name, status, cost_code_id AS "costCodeId" FROM expense_categories WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, id]);
  if (!category) throw errors.notFound('Category');
  return category;
}

export const create = (auth, { name, costCodeId }) => saving(auth, costCodeId, async (db) => {
  const { rows: [{ id }] } = await db.query('INSERT INTO expense_categories (tenant_id, name, cost_code_id) VALUES ($1, $2, $3) RETURNING id', [auth.tenantId, name, costCodeId]);
  await audit(db, auth, { action: 'create', entityId: id, summary: `Added expense category ${name}`, after: { name, costCodeId } });
});

export const update = (auth, id, { name, costCodeId }) => saving(auth, costCodeId, async (db) => {
  const before = await lockCategory(db, auth, id);
  await db.query('UPDATE expense_categories SET name = $3, cost_code_id = $4 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, name, costCodeId]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Changed expense category ${before.name}`, before, after: { name, costCodeId } });
});

export const setStatus = (auth, id, status) => saving(auth, null, async (db) => {
  const before = await lockCategory(db, auth, id);
  if (before.status === status) return;
  await db.query('UPDATE expense_categories SET status = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, status]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `${status === 'archived' ? 'Archived' : 'Restored'} expense category ${before.name}`, before: { status: before.status }, after: { status } });
});

// Names that already exist are left alone, so a double tap adds nothing twice
export const addStarter = (auth) => saving(auth, null, async (db) => {
  for (const name of STARTER) {
    const { rows: [added] } = await db.query('INSERT INTO expense_categories (tenant_id, name) VALUES ($1, $2) ON CONFLICT (tenant_id, lower(name)) DO NOTHING RETURNING id', [auth.tenantId, name]);
    if (added) await audit(db, auth, { action: 'create', entityId: added.id, summary: `Added expense category ${name}`, after: { name } });
  }
});
