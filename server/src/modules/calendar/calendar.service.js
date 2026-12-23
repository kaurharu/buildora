import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal, weekStart } from '../../lib/dates.js';
import { errors } from '../../lib/errors.js';
import { findEntries, findEvent } from './calendar.repository.js';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'calendar_event', ...entry });

// Whole weeks around one month. Anything that is not a month shows this month.
export async function month(auth, value) {
  const today = todayLocal();
  const shown = /^20\d{2}-(0[1-9]|1[0-2])$/.test(value) ? value : today.slice(0, 7);
  const firstOfNext = `${addDays(`${shown}-28`, 4).slice(0, 7)}-01`;
  const from = weekStart(`${shown}-01`);
  const to = addDays(weekStart(addDays(firstOfNext, -1)), 6);
  return { month: shown, from, to, today, items: await findEntries(auth.tenantId, from, to) };
}

export async function get(auth, id) {
  const event = await findEvent({ query }, auth.tenantId, id);
  if (!event) throw errors.notFound('Event');
  return event;
}

async function checkProject(db, auth, projectId) {
  if (!projectId) return;
  const { rowCount } = await db.query('SELECT 1 FROM projects WHERE tenant_id = $1 AND id = $2', [auth.tenantId, projectId]);
  if (!rowCount) throw errors.validation({ projectId: 'Choose a project from your list' });
}
const values = (e) => [e.title, e.day, e.startTime, e.projectId, e.notes];

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    await checkProject(db, auth, input.projectId);
    const { rows: [e] } = await db.query(
      'INSERT INTO calendar_events (tenant_id, created_by, title, day, start_time, project_id, notes) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [auth.tenantId, auth.userId, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: e.id, summary: `Added ${input.title} to the calendar`, after: input });
    return e.id;
  });
  return get(auth, id);
}

async function lock(db, auth, id) {
  const event = await findEvent(db, auth.tenantId, id, 'FOR UPDATE OF e');
  if (!event) throw errors.notFound('Event');
  return event;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const before = await lock(db, auth, id);
    await checkProject(db, auth, input.projectId);
    await db.query('UPDATE calendar_events SET title = $2, day = $3, start_time = $4, project_id = $5, notes = $6 WHERE id = $1', [id, ...values(input)]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed ${input.title} in the calendar`, before, after: input });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const before = await lock(db, auth, id);
    await db.query('DELETE FROM calendar_events WHERE id = $1', [id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted ${before.title} from the calendar`, before });
  });
}
