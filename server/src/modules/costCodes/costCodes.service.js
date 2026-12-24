// Cost codes of one business (1.11, CR-07): the headings that budgets, orders and invoices share
import { conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { query, withTransaction } from '../../db/pool.js';
import { addBuiltIn, BUILT_IN, codesOf } from './builtInCodes.js';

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

const tradesOf = async (auth, db = { query }) => (await db.query(
  'SELECT c.name FROM tenant_trades tt JOIN trade_categories c ON c.id = tt.trade_category_id WHERE tt.tenant_id = $1 ORDER BY c.sort_order, c.name', [auth.tenantId])).rows.map((r) => r.name);

// The lists to choose from: the trades of this business first
export async function builtIn(auth) {
  const mine = await tradesOf(auth);
  const others = BUILT_IN.map((b) => b.trade).filter((t) => !mine.includes(t));
  return { items: [...mine, ...others].map((trade) => ({ trade, isMyTrade: mine.includes(trade), codes: codesOf(trade) })) };
}

// One line in the activity log for each trade, not one for each code
export async function addForTrades(db, auth, trades) {
  for (const trade of trades) {
    const added = await addBuiltIn(db, auth, [trade]);
    if (added.length) await audit(db, auth, { action: 'create', entityId: added[0].id, summary: `Added ${added.length} built-in cost codes for ${trade}`, after: { codes: added.map(label).join(', ') } });
  }
}

export async function addTrade(auth, trade) {
  await withTransaction(async (db) => {
    const known = [...BUILT_IN.map((b) => b.trade), ...(await tradesOf(auth, db))];
    if (!known.includes(trade)) throw errors.validation({ trade: 'Choose a trade from the list' });
    await addForTrades(db, auth, [trade]);
  });
  return list(auth);
}

// For a business from before the codes came by themselves: the lists of its trades
export async function addStarter(auth) {
  await withTransaction(async (db) => {
    const trades = await tradesOf(auth, db);
    await addForTrades(db, auth, trades.length ? trades : ['Builder']);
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
