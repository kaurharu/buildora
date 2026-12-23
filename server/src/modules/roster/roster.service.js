// Roster (3.5): the office plans who works where. People see only their own shifts.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal, weekStart } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';

const WORKER_ROLES = ['supervisor', 'employee'];
const OPEN_PROJECT = `p.status IN ('planned', 'in_progress')`;
const SHIFT = `s.id, s.user_id AS "userId", u.full_name AS "fullName", s.project_id AS "projectId", p.name AS "projectName", s.work_date AS day,
  to_char(s.starts_at, 'HH24:MI') AS "startsAt", to_char(s.ends_at, 'HH24:MI') AS "endsAt", s.note`;
const FROM = 'FROM roster_shifts s JOIN projects p ON p.id = s.project_id JOIN users u ON u.id = s.user_id';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'roster', ...entry });
const tell = (db, auth, userId, title, body) => notify(db, { tenantId: auth.tenantId, userIds: [userId], kind: 'roster', title, body, link: '/roster' });

export async function list(auth, week) {
  const [{ rows: shifts }, { rows: people }, { rows: projects }] = await Promise.all([
    query(`SELECT ${SHIFT} ${FROM} WHERE s.tenant_id = $1 AND s.work_date BETWEEN $2 AND $3 ORDER BY s.work_date, s.starts_at, u.full_name, s.id`,
      [auth.tenantId, week, addDays(week, 6)]),
    query(
      `SELECT u.id, u.full_name AS "fullName" FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.tenant_id = $1 AND m.role = ANY($2) AND m.status = 'active' ORDER BY u.full_name, u.id`, [auth.tenantId, WORKER_ROLES]),
    query(`SELECT p.id, p.name FROM projects p WHERE p.tenant_id = $1 AND ${OPEN_PROJECT} ORDER BY p.name, p.id`, [auth.tenantId]),
  ]);
  return { weekStart: week, today: todayLocal(), shifts, people, projects };
}

// My shifts from today on
export async function mine(auth) {
  const { rows } = await query(
    `SELECT ${SHIFT}, concat_ws(', ', p.street, p.suburb) AS address ${FROM}
      WHERE s.tenant_id = $1 AND s.user_id = $2 AND s.work_date >= $3 AND ${OPEN_PROJECT} ORDER BY s.work_date, s.starts_at LIMIT 60`,
    [auth.tenantId, auth.userId, todayLocal()],
  );
  return { today: todayLocal(), shifts: rows };
}

// Locks the people in a fixed order, so two changes at once cannot plan someone twice or block each other
async function lockPeople(db, auth, userIds) {
  const { rows } = await db.query(
    `SELECT u.id, u.full_name AS "fullName", m.role FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.tenant_id = $1 AND m.user_id = ANY($2) AND m.role = ANY($3) AND m.status = 'active' ORDER BY m.user_id FOR UPDATE OF m`,
    [auth.tenantId, userIds, WORKER_ROLES],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

async function findOverlap(db, auth, { userId, day, startsAt, endsAt }) {
  const { rows } = await db.query(
    `SELECT p.name FROM roster_shifts s JOIN projects p ON p.id = s.project_id
      WHERE s.tenant_id = $1 AND s.user_id = $2 AND s.work_date = $3 AND s.starts_at < $5 AND s.ends_at > $4 LIMIT 1`,
    [auth.tenantId, userId, day, startsAt, endsAt],
  );
  return rows[0] || null;
}

async function isAway(db, auth, userId, day) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM leave_requests WHERE tenant_id = $1 AND user_id = $2 AND status = 'approved' AND $3 BETWEEN first_day AND last_day LIMIT 1`,
    [auth.tenantId, userId, day],
  );
  return rowCount > 0;
}

// A planned person must be on the project's team, or they could not clock in there
const joinTeam = (db, auth, { projectId, person }) => db.query(
  `INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project, created_by) VALUES ($1, $2, $3, $4, $5)
   ON CONFLICT (project_id, user_id, (role_on_project = 'client')) DO UPDATE SET status = 'active', role_on_project = excluded.role_on_project`,
  [auth.tenantId, projectId, person.id, person.role === 'supervisor' ? 'supervisor' : 'worker', auth.userId],
);

const insertShift = (db, auth, { userId, projectId, day, startsAt, endsAt, note }) => db.query(
  `INSERT INTO roster_shifts (tenant_id, user_id, project_id, work_date, starts_at, ends_at, note, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
  [auth.tenantId, userId, projectId, day, startsAt, endsAt, note, auth.userId],
);

const daysText = (n) => (n === 1 ? '1 day' : `${n} days`);

export async function add(auth, { userId, projectId, days, startsAt, endsAt, note }) {
  if (days[0] < todayLocal()) throw errors.validation({ days: 'Choose days from today on.' });
  if (days.at(-1) > addDays(todayLocal(), 365)) throw errors.validation({ days: 'Choose days in the next year.' });
  await withTransaction(async (db) => {
    const person = (await lockPeople(db, auth, [userId])).get(userId);
    if (!person) throw errors.validation({ userId: 'Choose an active worker or supervisor' });
    const { rows: [project] } = await db.query(`SELECT p.name FROM projects p WHERE p.tenant_id = $1 AND p.id = $2 AND ${OPEN_PROJECT}`, [auth.tenantId, projectId]);
    if (!project) throw errors.validation({ projectId: 'Choose a project that is still open' });
    for (const day of days) {
      const other = await findOverlap(db, auth, { userId, day, startsAt, endsAt });
      if (other) throw conflict('ALREADY_ROSTERED', `${person.fullName} is already on ${other.name} at this time on ${dayText(day)}.`);
      if (await isAway(db, auth, userId, day)) throw conflict('ON_LEAVE', `${person.fullName} is on leave on ${dayText(day)}.`);
      await insertShift(db, auth, { userId, projectId, day, startsAt, endsAt, note });
    }
    await joinTeam(db, auth, { projectId, person });
    await tell(db, auth, userId, `You are rostered on ${project.name}`, `${daysText(days.length)}, from ${dayText(days[0])}`);
    await audit(db, auth, { action: 'create', entityId: userId, summary: `Rostered ${person.fullName} on ${project.name}: ${daysText(days.length)} from ${days[0]}`,
      after: { days, startsAt, endsAt } });
  });
  return list(auth, weekStart(days[0]));
}

export async function remove(auth, shiftId) {
  let week;
  await withTransaction(async (db) => {
    const { rows: [shift] } = await db.query(`SELECT ${SHIFT} ${FROM} WHERE s.tenant_id = $1 AND s.id = $2 FOR UPDATE OF s`, [auth.tenantId, shiftId]);
    if (!shift) throw errors.notFound('Shift');
    if (shift.day < todayLocal()) throw businessRule('SHIFT_PAST', 'This day is over, so its roster stays as it was.');
    week = weekStart(shift.day);
    await db.query('DELETE FROM roster_shifts WHERE id = $1', [shiftId]);
    await tell(db, auth, shift.userId, `Your shift on ${dayText(shift.day)} was cancelled`, shift.projectName);
    await audit(db, auth, { action: 'delete', entityId: shift.userId, summary: `Removed ${shift.fullName} from the roster of ${shift.projectName} on ${shift.day}`,
      before: { day: shift.day, startsAt: shift.startsAt, endsAt: shift.endsAt } });
  });
  return list(auth, week);
}

// Copies the week before into this one. Shifts that no longer fit are left out and counted.
export async function copyWeekBefore(auth, week) {
  let copied = 0;
  let skipped = 0;
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `SELECT ${SHIFT}, ${OPEN_PROJECT} AS "projectOpen" ${FROM} WHERE s.tenant_id = $1 AND s.work_date BETWEEN $2 AND $3 ORDER BY s.work_date, s.starts_at, s.id`,
      [auth.tenantId, addDays(week, -7), addDays(week, -1)],
    );
    if (!rows.length) throw businessRule('NOTHING_TO_COPY', 'The week before has no shifts to copy.');
    const people = await lockPeople(db, auth, [...new Set(rows.map((r) => r.userId))]);
    const perPerson = new Map();
    for (const old of rows) {
      const shift = { ...old, day: addDays(old.day, 7) };
      const person = people.get(shift.userId);
      if (!person || !old.projectOpen || shift.day < todayLocal() || (await findOverlap(db, auth, shift)) || (await isAway(db, auth, shift.userId, shift.day))) {
        skipped += 1;
        continue;
      }
      await insertShift(db, auth, shift);
      await joinTeam(db, auth, { projectId: shift.projectId, person });
      perPerson.set(shift.userId, (perPerson.get(shift.userId) || 0) + 1);
      copied += 1;
    }
    for (const [userId, count] of perPerson) {
      await tell(db, auth, userId, 'Your roster is ready', `${count === 1 ? '1 shift' : `${count} shifts`} in the week from ${dayText(week)}`);
    }
    if (copied) await audit(db, auth, { action: 'create', entityId: auth.tenantId, summary: `Copied the roster into the week from ${week}`, after: { copied, skipped } });
  });
  return { ...(await list(auth, week)), copied, skipped };
}
