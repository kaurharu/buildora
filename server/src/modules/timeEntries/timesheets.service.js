// Timesheets (F3, F6): the office checks a person's week, corrects it, and approves it.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal, weekStart } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { SELECT } from './timeEntries.service.js';

const WORKER_ROLES = ['supervisor', 'employee'];
const MAX_DAYS_BACK = 90;
const WORKED = `floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes`;

// Everyone with hours in the week, plus active people without any, so a missing timesheet is easy to see
export async function list(auth, week) {
  const { rows: items } = await query(
    `SELECT u.id, u.full_name AS "fullName", m.role, COALESCE(m.employee_type, 'tfn') AS "employeeType",
            count(t.id)::int AS "entryCount",
            count(t.id) FILTER (WHERE t.clocked_out_at IS NULL)::int AS "openCount",
            count(t.id) FILTER (WHERE t.clocked_out_at IS NOT NULL AND t.approved_at IS NULL)::int AS "toApprove",
            COALESCE(sum(${WORKED}), 0)::int AS "totalMinutes"
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN time_entries t ON t.tenant_id = m.tenant_id AND t.user_id = m.user_id AND t.work_date BETWEEN $3 AND $4
      WHERE m.tenant_id = $1 AND m.role = ANY($2)
      GROUP BY u.id, m.role, m.employee_type, m.status
     HAVING count(t.id) > 0 OR m.status = 'active'
      ORDER BY count(t.id) = 0, u.full_name, u.id`,
    [auth.tenantId, WORKER_ROLES, week, addDays(week, 6)],
  );
  const { rows: [older] } = await query(
    `SELECT count(DISTINCT t.user_id)::int AS people, max(t.work_date) AS "lastDay"
       FROM time_entries t WHERE t.tenant_id = $1 AND t.approved_at IS NULL AND t.work_date < $2`,
    [auth.tenantId, week],
  );
  return { weekStart: week, today: todayLocal(), items, earlier: older.people ? { people: older.people, week: weekStart(older.lastDay) } : null };
}

async function findPerson(db, auth, userId, lock = '') {
  const { rows: [person] } = await db.query(
    `SELECT u.id, u.full_name AS "fullName", m.role, COALESCE(m.employee_type, 'tfn') AS "employeeType"
       FROM memberships m JOIN users u ON u.id = m.user_id
      WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.role = ANY($3) ${lock}`,
    [auth.tenantId, userId, WORKER_ROLES],
  );
  if (!person) throw errors.notFound('Person');
  return person;
}
// Changes to one person's hours wait for each other, so two of them can never overlap
const lockPerson = (db, auth, userId) => findPerson(db, auth, userId, 'FOR UPDATE OF m');

async function weekOf(auth, userId, week) {
  const { rows } = await query(
    `${SELECT} WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.work_date BETWEEN $3 AND $4 ORDER BY t.clocked_in_at`,
    [auth.tenantId, userId, week, addDays(week, 6)],
  );
  return { weekStart: week, today: todayLocal(), entries: rows, totalMinutes: rows.reduce((sum, e) => sum + (e.workedMinutes ?? 0), 0) };
}

export const mine = (auth, week) => weekOf(auth, auth.userId, week);

export async function get(auth, userId, week) {
  const [person, sheet, { rows: projects }] = await Promise.all([
    findPerson({ query }, auth, userId),
    weekOf(auth, userId, week),
    query(`SELECT id, name FROM projects WHERE tenant_id = $1 AND status <> 'closed' ORDER BY name, id`, [auth.tenantId]),
  ]);
  return { person, ...sheet, projects };
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'time_entry', ...entry });
const tell = (db, auth, userId, title, body) => notify(db, { tenantId: auth.tenantId, userIds: [userId], kind: 'hours', title, body, link: '/clock' });
const hours = (minutes) => `${Math.floor(minutes / 60)} h ${minutes % 60} min`;

// minutes: the total the office saw on screen. If the hours changed meanwhile, nothing is approved.
export async function approve(auth, userId, { week, minutes }) {
  const monday = weekStart(week);
  await withTransaction(async (db) => {
    const { fullName } = await lockPerson(db, auth, userId);
    const { rows } = await db.query(
      `SELECT t.id, ${WORKED} AS minutes FROM time_entries t
        WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.work_date BETWEEN $3 AND $4 AND t.clocked_out_at IS NOT NULL AND t.approved_at IS NULL
        FOR UPDATE`,
      [auth.tenantId, userId, monday, addDays(monday, 6)],
    );
    if (!rows.length) throw businessRule('NOTHING_TO_APPROVE', 'There are no hours to approve in this week.');
    const total = rows.reduce((sum, r) => sum + r.minutes, 0);
    if (total !== minutes) throw conflict('HOURS_CHANGED', 'These hours changed while you were looking. Check them again, then approve.');
    await db.query('UPDATE time_entries SET approved_at = now(), approved_by = $2 WHERE id = ANY($1)', [rows.map((r) => r.id), auth.userId]);
    await tell(db, auth, userId, `Your hours were approved: ${hours(total)}`, `Week from ${dayText(monday)}`);
    await audit(db, auth, { action: 'update', entityId: userId, summary: `Approved ${hours(total)} of ${fullName}, week from ${monday}`,
      before: { approvedMinutes: 0 }, after: { approvedMinutes: total } });
  });
  return get(auth, userId, monday);
}

export async function undoApproval(auth, userId, { week }) {
  const monday = weekStart(week);
  await withTransaction(async (db) => {
    const { fullName } = await lockPerson(db, auth, userId);
    const { rows: [used] } = await db.query(
      `SELECT bool_or(worker_invoice_id IS NOT NULL) AS invoiced, bool_or(payslip_id IS NOT NULL) AS paid
         FROM time_entries WHERE tenant_id = $1 AND user_id = $2 AND work_date BETWEEN $3 AND $4`,
      [auth.tenantId, userId, monday, addDays(monday, 6)],
    );
    if (used.paid) throw businessRule('ALREADY_PAID', `These hours of ${fullName} are in a finalised pay run. Reopen that pay run first.`);
    if (used.invoiced) throw businessRule('ALREADY_INVOICED', `${fullName} already sent an invoice for these hours. They can withdraw it first.`);
    const { rowCount } = await db.query(
      `UPDATE time_entries SET approved_at = NULL, approved_by = NULL
        WHERE tenant_id = $1 AND user_id = $2 AND work_date BETWEEN $3 AND $4 AND approved_at IS NOT NULL`,
      [auth.tenantId, userId, monday, addDays(monday, 6)],
    );
    if (!rowCount) throw businessRule('NOT_APPROVED', 'There are no approved hours in this week.');
    await audit(db, auth, { action: 'update', entityId: userId, summary: `Undid the approval of ${fullName}, week from ${monday}`,
      before: { approved: true }, after: { approved: false } });
  });
  return get(auth, userId, monday);
}

// The rules for typed times. Returns the visit with real dates.
async function checkVisit(db, auth, userId, { projectId, clockedInAt, clockedOutAt, breakMinutes }, entryId = null) {
  const start = new Date(clockedInAt);
  const end = new Date(clockedOutAt);
  const invalid = (field, message) => errors.validation({ [field]: message });
  const workDate = todayLocal(start);
  const minutes = (end - start) / 60_000;
  if (workDate < addDays(todayLocal(), -MAX_DAYS_BACK)) throw invalid('clockedInAt', `Choose a day in the last ${MAX_DAYS_BACK} days.`);
  if (end > new Date()) throw invalid('clockedOutAt', 'This time has not come yet.');
  if (minutes <= 0) throw invalid('clockedOutAt', 'The end must be after the start.');
  if (minutes > 24 * 60) throw invalid('clockedOutAt', 'A visit is at most 24 hours. Check the day.');
  if (breakMinutes >= minutes) throw invalid('breakMinutes', 'The break cannot be longer than the time on site.');
  const { rows: [project] } = await db.query(`SELECT name FROM projects WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, projectId]);
  if (!project) throw invalid('projectId', 'Choose a project');
  const { rowCount: overlaps } = await db.query(
    `SELECT 1 FROM time_entries WHERE tenant_id = $1 AND user_id = $2 AND id IS DISTINCT FROM $3
        AND clocked_in_at < $5 AND COALESCE(clocked_out_at, 'infinity') > $4 LIMIT 1`,
    [auth.tenantId, userId, entryId, start, end],
  );
  if (overlaps) throw invalid('clockedInAt', 'These times overlap another entry of this person.');
  return { projectId, projectName: project.name, workDate, start, end, breakMinutes };
}

export async function add(auth, userId, input) {
  let week;
  await withTransaction(async (db) => {
    const { fullName } = await lockPerson(db, auth, userId);
    const visit = await checkVisit(db, auth, userId, input);
    week = weekStart(visit.workDate);
    const { rows: [{ id }] } = await db.query(
      `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, break_minutes, in_by, in_reason, out_by, out_reason)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $9) RETURNING id`,
      [auth.tenantId, visit.projectId, userId, visit.workDate, visit.start, visit.end, visit.breakMinutes, auth.userId, input.reason],
    );
    await tell(db, auth, userId, `The office added hours for ${dayText(visit.workDate)}`, `${visit.projectName}. Reason: ${input.reason}`);
    await audit(db, auth, { action: 'create', entityId: id, summary: `Added hours for ${fullName} on ${visit.workDate}: ${input.reason}`, after: visit });
  });
  return get(auth, userId, week);
}

// Loads an entry that may still change. The person is locked first, always in the same order.
async function lockEntry(db, auth, userId, entryId) {
  const { fullName } = await lockPerson(db, auth, userId);
  const { rows: [entry] } = await db.query(
    `SELECT t.*, p.name AS project_name FROM time_entries t JOIN projects p ON p.id = t.project_id
      WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.id = $3 FOR UPDATE OF t`,
    [auth.tenantId, userId, entryId],
  );
  if (!entry) throw errors.notFound('Entry');
  if (entry.approved_at) throw businessRule('ALREADY_APPROVED', 'These hours are approved. Undo the approval first.');
  return { fullName, entry };
}

const view = (e) => ({ projectName: e.project_name, start: e.clocked_in_at, end: e.clocked_out_at, breakMinutes: e.break_minutes });

export async function change(auth, userId, entryId, input) {
  let week;
  await withTransaction(async (db) => {
    const { fullName, entry } = await lockEntry(db, auth, userId, entryId);
    const visit = await checkVisit(db, auth, userId, input, entryId);
    week = weekStart(visit.workDate);
    // Someone still on the clock is clocked out by the office here
    const closing = entry.clocked_out_at === null;
    await db.query(
      `UPDATE time_entries SET project_id = $3, work_date = $4, clocked_in_at = $5, clocked_out_at = $6, break_minutes = $7, edited_by = $8, edit_reason = $9,
              out_by = CASE WHEN $10 THEN $8 ELSE out_by END, out_reason = CASE WHEN $10 THEN $9 ELSE out_reason END
        WHERE tenant_id = $1 AND id = $2`,
      [auth.tenantId, entryId, visit.projectId, visit.workDate, visit.start, visit.end, visit.breakMinutes, auth.userId, input.reason, closing],
    );
    await tell(db, auth, userId, `The office changed your hours of ${dayText(visit.workDate)}`, `${visit.projectName}. Reason: ${input.reason}`);
    const { projectName, start, end, breakMinutes } = visit;
    await audit(db, auth, { action: 'update', entityId: entryId, summary: `Changed the hours of ${fullName} on ${visit.workDate}: ${input.reason}`,
      before: view(entry), after: { projectName, start, end, breakMinutes } });
  });
  return get(auth, userId, week);
}

export async function remove(auth, userId, entryId, { reason }) {
  let week;
  await withTransaction(async (db) => {
    const { fullName, entry } = await lockEntry(db, auth, userId, entryId);
    week = weekStart(entry.work_date);
    await db.query('DELETE FROM time_entries WHERE tenant_id = $1 AND id = $2', [auth.tenantId, entryId]);
    await tell(db, auth, userId, `The office removed your hours of ${dayText(entry.work_date)}`, `${entry.project_name}. Reason: ${reason}`);
    await audit(db, auth, { action: 'delete', entityId: entryId, summary: `Removed hours of ${fullName} on ${entry.work_date}: ${reason}`, before: view(entry) });
  });
  return get(auth, userId, week);
}
