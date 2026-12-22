// Tax rates and thresholds for the whole platform (K2). Values that have started are never changed,
// because orders and invoices of those days were worked out with them.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { KEYS } from './taxSettings.schemas.js';

const COLUMNS = 'id, key, value::float8 AS value, effective_from AS "effectiveFrom"';

export async function list() {
  const { rows } = await query(`SELECT ${COLUMNS} FROM tax_settings ORDER BY effective_from DESC`);
  const today = todayLocal();
  return {
    items: KEYS.map((key) => {
      const values = rows.filter((r) => r.key === key).map(({ key: _, ...v }) => v);
      const [current, ...earlier] = values.filter((v) => v.effectiveFrom <= today);
      return { key, current, earlier, upcoming: values.filter((v) => v.effectiveFrom > today).reverse() };
    }),
  };
}

const audit = (db, auth, entry) => recordAudit(db, { actorUserId: auth.userId, entityType: 'tax_setting', ...entry });

export async function create(auth, { key, value, effectiveFrom }) {
  if (effectiveFrom <= todayLocal()) throw errors.validation({ effectiveFrom: 'Choose a date after today. Values already in use cannot change.' });
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO tax_settings (key, value, effective_from, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING ${COLUMNS}`,
      [key, value, effectiveFrom, auth.userId],
    );
    if (!rows[0]) throw conflict('DATE_IN_USE', 'There is already a new value for this day.', { effectiveFrom: 'Already used. Remove that value first.' });
    await audit(db, auth, { action: 'create', entityId: rows[0].id, summary: `Planned ${key} ${value} from ${effectiveFrom}`, after: rows[0] });
  });
  return list();
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const { rows } = await db.query(`SELECT ${COLUMNS} FROM tax_settings WHERE id = $1 FOR UPDATE`, [id]);
    if (!rows[0]) throw errors.notFound('Tax setting');
    if (rows[0].effectiveFrom <= todayLocal()) throw businessRule('ALREADY_IN_USE', 'This value is already in use, so it cannot be removed.');
    await db.query('DELETE FROM tax_settings WHERE id = $1', [id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Removed the planned ${rows[0].key} from ${rows[0].effectiveFrom}`, before: rows[0] });
  });
  return list();
}
