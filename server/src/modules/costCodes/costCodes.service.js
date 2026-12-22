// Cost codes of one business (1.11, CR-07): the headings that budgets, orders and invoices share
import { conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { query, withTransaction } from '../../db/pool.js';

// A common order of work for a house. A business adds it with one tap, then changes it freely (CT-05).
const STARTER_CODES = [
  ['01', 'Site works'], ['02', 'Slab'], ['03', 'Frame'], ['04', 'Roofing'], ['05', 'Bricks and cladding'],
  ['06', 'Windows and doors'], ['07', 'Plumbing'], ['08', 'Electrical'], ['09', 'Painting'], ['10', 'Plastering'],
  ['11', 'Kitchen and joinery'], ['12', 'Tiling and flooring'], ['13', 'Landscaping'], ['14', 'Permits and fees'],
];

const label = (c) => `${c.code} ${c.name}`;
const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'cost_code', ...entry });

// The unique constraint is the final judge, so two people saving at once cannot create a duplicate
async function saving(fn) {
  try {
    return await withTransaction(fn);
  } catch (err) {
    if (err.code !== '23505' || err.constraint !== 'cost_codes_code_uq') throw err;
    const message = 'This code is already used. Check the archived ones too.';
    throw conflict('CODE_TAKEN', message, { code: message });
  }
}

async function lockCode(db, auth, id) {
  const { rows } = await db.query('SELECT * FROM cost_codes WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, id]);
  if (!rows[0]) throw errors.notFound('Cost code');
  return rows[0];
}

// Whole numbers sort as numbers (2 before 10); anything else follows in alphabetical order
export async function list(auth) {
  const { rows } = await query(
    `SELECT id, code, name, status FROM cost_codes WHERE tenant_id = $1
      ORDER BY CASE WHEN code ~ '^[0-9]+$' THEN code::bigint END NULLS LAST, code`,
    [auth.tenantId],
  );
  return { items: rows };
}

export async function create(auth, { code, name }) {
  await saving(async (db) => {
    const { rows } = await db.query(
      'INSERT INTO cost_codes (tenant_id, code, name, created_by) VALUES ($1, $2, $3, $4) RETURNING id',
      [auth.tenantId, code, name, auth.userId],
    );
    await audit(db, auth, { action: 'create', entityId: rows[0].id, summary: `Added cost code ${code} ${name}`, after: { code, name } });
  });
  return list(auth);
}

// Codes that already exist are left alone, so a double tap adds nothing twice
export async function addStarter(auth) {
  await withTransaction(async (db) => {
    for (const [code, name] of STARTER_CODES) {
      const { rows } = await db.query(
        `INSERT INTO cost_codes (tenant_id, code, name, created_by) VALUES ($1, $2, $3, $4)
         ON CONFLICT (tenant_id, code) DO NOTHING RETURNING id`,
        [auth.tenantId, code, name, auth.userId],
      );
      if (rows[0]) await audit(db, auth, { action: 'create', entityId: rows[0].id, summary: `Added cost code ${code} ${name}`, after: { code, name } });
    }
  });
  return list(auth);
}

export async function update(auth, id, { code, name }) {
  await saving(async (db) => {
    const before = await lockCode(db, auth, id);
    await db.query('UPDATE cost_codes SET code = $3, name = $4 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, code, name]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed cost code ${label(before)}`,
      before: { code: before.code, name: before.name }, after: { code, name } });
  });
  return list(auth);
}

export async function setStatus(auth, id, status) {
  await withTransaction(async (db) => {
    const row = await lockCode(db, auth, id);
    if (row.status === status) return;
    await db.query('UPDATE cost_codes SET status = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, status]);
    await audit(db, auth, { action: 'update', entityId: id,
      summary: `${status === 'archived' ? 'Archived' : 'Restored'} cost code ${label(row)}`, before: { status: row.status }, after: { status } });
  });
  return list(auth);
}
