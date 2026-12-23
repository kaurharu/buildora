// Leave (F2, 3.6): a person asks, the office approves or declines, and the roster follows.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, daysBetween, isWeekend, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { leaveBalances } from './balances.js';

const WORKER_ROLES = ['supervisor', 'employee'];
const MAX_DAYS = 180;
const NAMES = { annual: 'annual leave', personal: 'personal leave', unpaid: 'unpaid leave', unavailable: 'days not available' };
const PAID = ['annual', 'personal'];

const REQUEST = `l.id, l.type, l.first_day AS "firstDay", l.last_day AS "lastDay", l.paid_minutes AS "paidMinutes", l.note, l.status,
  l.decline_reason AS "declineReason", l.created_at AS "createdAt"`;
const dates = (r) => (r.firstDay === r.lastDay ? dayText(r.firstDay) : `${dayText(r.firstDay)} to ${dayText(r.lastDay)}`);
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'leave', ...entry });

async function findPerson(db, auth, userId, lock = '') {
  const { rows: [person] } = await db.query(
    `SELECT u.id, u.full_name AS "fullName", COALESCE(m.employee_type, 'tfn') AS "employeeType", r.employment_basis AS basis
       FROM memberships m JOIN users u ON u.id = m.user_id
       LEFT JOIN employee_records r ON r.tenant_id = m.tenant_id AND r.user_id = m.user_id
      WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.role = ANY($3) ${lock}`,
    [auth.tenantId, userId, WORKER_ROLES],
  );
  if (!person) throw errors.notFound('Person');
  return person;
}

// Which kinds this person can ask for
export function typesFor({ employeeType, basis }) {
  if (employeeType === 'abn') return ['unavailable'];
  return ['full_time', 'part_time'].includes(basis) ? ['annual', 'personal', 'unpaid'] : ['unpaid'];
}

export async function mine(auth) {
  const person = await findPerson({ query }, auth, auth.userId);
  const [balances, { rows }] = await Promise.all([
    leaveBalances({ query }, { tenantId: auth.tenantId, userIds: [auth.userId], today: todayLocal() }),
    query(`SELECT ${REQUEST} FROM leave_requests l WHERE l.tenant_id = $1 AND l.user_id = $2 ORDER BY l.first_day DESC, l.created_at DESC LIMIT 50`, [auth.tenantId, auth.userId]),
  ]);
  const today = todayLocal();
  return { today, types: typesFor(person), balance: balances.get(auth.userId) || null, requests: rows.map((r) => ({ ...r, canCancel: r.status === 'requested' || (r.status === 'approved' && r.firstDay > today) })) };
}

// Weekdays share the hours evenly; a weekend-only request uses the weekend. Leftover minutes go to the first days.
export function splitOverDays(firstDay, lastDay, minutes) {
  const all = Array.from({ length: daysBetween(firstDay, lastDay) + 1 }, (_, i) => addDays(firstDay, i));
  const weekdays = all.filter((d) => !isWeekend(d));
  const days = weekdays.length ? weekdays : all;
  const each = Math.floor(minutes / days.length);
  const extra = minutes % days.length;
  return days.map((day, i) => ({ day, minutes: each + (i < extra ? 1 : 0) }));
}

export async function ask(auth, { type, firstDay, lastDay, hours, note }) {
  const invalid = (field, message) => errors.validation({ [field]: message });
  const today = todayLocal();
  if (firstDay < addDays(today, -30)) throw invalid('firstDay', 'Choose a day in the last 30 days or later. For older days, ask your office.');
  if (firstDay > addDays(today, 730)) throw invalid('firstDay', 'Choose a day in the next two years.');
  if (daysBetween(firstDay, lastDay) >= MAX_DAYS) throw invalid('lastDay', `Ask for at most ${MAX_DAYS} days at a time.`);
  const paid = PAID.includes(type);
  const minutes = paid ? Math.round((hours || 0) * 60) : 0;
  const days = splitOverDays(firstDay, lastDay, minutes);
  if (paid && !minutes) throw invalid('hours', 'Enter how many hours of leave you need');
  if (paid && minutes > days.length * 12 * 60) throw invalid('hours', 'This is more than 12 hours a day. Check the hours.');
  await withTransaction(async (db) => {
    const person = await findPerson(db, auth, auth.userId, 'FOR UPDATE OF m');
    if (!typesFor(person).includes(type)) throw invalid('type', 'This kind of leave is not available to you. Ask your office.');
    const { rowCount: overlaps } = await db.query(
      `SELECT 1 FROM leave_requests WHERE tenant_id = $1 AND user_id = $2 AND status IN ('requested', 'approved') AND first_day <= $4 AND last_day >= $3 LIMIT 1`,
      [auth.tenantId, auth.userId, firstDay, lastDay],
    );
    if (overlaps) throw conflict('LEAVE_OVERLAPS', 'You already asked for leave on some of these days. Cancel that request first.');
    const { rows: [{ id }] } = await db.query(
      `INSERT INTO leave_requests (tenant_id, user_id, type, first_day, last_day, paid_minutes, note) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [auth.tenantId, auth.userId, type, firstDay, lastDay, minutes, note],
    );
    if (paid) {
      await db.query(`INSERT INTO leave_days (tenant_id, request_id, day, minutes) SELECT $1, $2, d.day, d.minutes FROM unnest($3::date[], $4::int[]) AS d(day, minutes)`,
        [auth.tenantId, id, days.map((d) => d.day), days.map((d) => d.minutes)]);
    }
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId, 'leave'), kind: 'leave', title: `${person.fullName} asks for ${NAMES[type]}`, body: dates({ firstDay, lastDay }), link: '/leave' });
    await audit(db, auth, { action: 'create', entityId: id, summary: `Asked for ${NAMES[type]}, ${firstDay} to ${lastDay}`, after: { type, firstDay, lastDay, minutes } });
  });
  return mine(auth);
}

// ---------- Office ----------

const SHIFTS_IN_DAYS = `FROM roster_shifts s WHERE s.tenant_id = l.tenant_id AND s.user_id = l.user_id AND s.work_date BETWEEN l.first_day AND l.last_day`;

export async function list(auth) {
  const today = todayLocal();
  const { rows } = await query(
    `SELECT ${REQUEST}, l.user_id AS "userId", u.full_name AS "fullName", d.full_name AS "decidedBy",
            (SELECT count(*)::int ${SHIFTS_IN_DAYS} AND s.work_date >= $2) AS "shiftCount"
       FROM leave_requests l JOIN users u ON u.id = l.user_id LEFT JOIN users d ON d.id = l.decided_by
      WHERE l.tenant_id = $1 AND (l.status = 'requested' OR l.last_day >= $2::date - 60)
      ORDER BY l.status = 'requested' DESC, CASE WHEN l.last_day >= $2 THEN 0 ELSE 1 END, l.first_day, l.created_at LIMIT 300`,
    [auth.tenantId, today],
  );
  const balances = await leaveBalances({ query }, { tenantId: auth.tenantId, userIds: [...new Set(rows.map((r) => r.userId))], today });
  const withBalance = rows.map((r) => ({ ...r, balance: balances.get(r.userId) || null }));
  return {
    today,
    waiting: withBalance.filter((r) => r.status === 'requested'),
    upcoming: withBalance.filter((r) => r.status === 'approved' && r.lastDay >= today),
    earlier: withBalance.filter((r) => r.status !== 'requested' && !(r.status === 'approved' && r.lastDay >= today)).reverse(),
  };
}

async function lockRequest(db, auth, id) {
  const { rows: [request] } = await db.query(
    `SELECT ${REQUEST}, l.user_id AS "userId", u.full_name AS "fullName" FROM leave_requests l JOIN users u ON u.id = l.user_id
      WHERE l.tenant_id = $1 AND l.id = $2 FOR UPDATE OF l`, [auth.tenantId, id]);
  if (!request) throw errors.notFound('Leave request');
  return request;
}

const setStatus = (db, auth, id, status, reason = null) => db.query(
  'UPDATE leave_requests SET status = $3, decline_reason = $4, decided_by = $5, decided_at = now() WHERE tenant_id = $1 AND id = $2',
  [auth.tenantId, id, status, reason, auth.userId]);
const tell = (db, auth, userId, title, body) => notify(db, { tenantId: auth.tenantId, userIds: [userId], kind: 'leave', title, body, link: '/leave' });
const alreadyDecided = () => conflict('ALREADY_DECIDED', 'This request was already answered or cancelled.');

export async function approve(auth, id) {
  await withTransaction(async (db) => {
    // The person first, as the roster does, so a shift cannot be added while their leave is approved
    const { rows: [owner] } = await db.query('SELECT user_id FROM leave_requests WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id]);
    if (!owner) throw errors.notFound('Leave request');
    await findPerson(db, auth, owner.user_id, 'FOR UPDATE OF m');
    const request = await lockRequest(db, auth, id);
    if (request.status !== 'requested') throw alreadyDecided();
    await setStatus(db, auth, id, 'approved');
    const { rowCount: removed } = await db.query(
      `DELETE FROM roster_shifts WHERE tenant_id = $1 AND user_id = $2 AND work_date BETWEEN $3 AND $4 AND work_date >= $5`,
      [auth.tenantId, request.userId, request.firstDay, request.lastDay, todayLocal()]);
    await tell(db, auth, request.userId, `Approved: your ${NAMES[request.type]}`, dates(request));
    await audit(db, auth, { action: 'update', entityId: id, summary: `Approved ${NAMES[request.type]} of ${request.fullName}, ${request.firstDay} to ${request.lastDay}`,
      before: { status: 'requested' }, after: { status: 'approved', shiftsRemoved: removed } });
  });
  return list(auth);
}

export async function decline(auth, id, { reason }) {
  await withTransaction(async (db) => {
    const request = await lockRequest(db, auth, id);
    if (request.status !== 'requested') throw alreadyDecided();
    await setStatus(db, auth, id, 'declined', reason);
    await tell(db, auth, request.userId, `Declined: your ${NAMES[request.type]}`, `${dates(request)}. Reason: ${reason}`);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Declined ${NAMES[request.type]} of ${request.fullName}: ${reason}`,
      before: { status: 'requested' }, after: { status: 'declined' } });
  });
  return list(auth);
}

// The person cancels before it starts. The office can also cancel later, for example when someone came to work after all.
export async function cancel(auth, id) {
  const office = ['owner', 'office_admin'].includes(auth.role);
  await withTransaction(async (db) => {
    // The person first, as a pay run does, so leave is never cancelled while it is being paid
    await db.query('SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = (SELECT user_id FROM leave_requests WHERE tenant_id = $1 AND id = $2) FOR UPDATE', [auth.tenantId, id]);
    const request = await lockRequest(db, auth, id);
    if (!office && request.userId !== auth.userId) throw errors.notFound('Leave request');
    if (!['requested', 'approved'].includes(request.status)) throw alreadyDecided();
    if (!office && request.status === 'approved' && request.firstDay <= todayLocal()) {
      throw businessRule('LEAVE_STARTED', 'This leave has already started. Ask your office to change it.');
    }
    const { rowCount: paid } = await db.query('SELECT 1 FROM leave_days WHERE tenant_id = $1 AND request_id = $2 AND payslip_id IS NOT NULL LIMIT 1', [auth.tenantId, id]);
    if (paid) throw businessRule('LEAVE_PAID', 'Some of this leave is in a finalised pay run. Reopen that pay run first.');
    await setStatus(db, auth, id, 'cancelled');
    if (office) await tell(db, auth, request.userId, `Cancelled: your ${NAMES[request.type]}`, dates(request));
    await audit(db, auth, { action: 'update', entityId: id, summary: `Cancelled ${NAMES[request.type]} of ${request.fullName}, ${request.firstDay} to ${request.lastDay}`,
      before: { status: request.status }, after: { status: 'cancelled' } });
  });
  return office ? list(auth) : mine(auth);
}

export async function balanceOf(auth, userId) {
  const person = await findPerson({ query }, auth, userId);
  const balances = await leaveBalances({ query }, { tenantId: auth.tenantId, userIds: [userId], today: todayLocal() });
  return { earnsLeave: typesFor(person).includes('annual'), balance: balances.get(userId) || null };
}

export async function setBalance(auth, userId, { from, annualHours, personalHours }) {
  if (from > todayLocal()) throw errors.validation({ from: 'Choose today or an earlier day.' });
  await withTransaction(async (db) => {
    const person = await findPerson(db, auth, userId, 'FOR UPDATE OF m');
    if (!typesFor(person).includes('annual')) throw businessRule('NO_PAID_LEAVE', 'Choose Full time or Part time under Job details first. Casual staff and ABN workers earn no paid leave.');
    const { rows: [before] } = await db.query('SELECT leave_from, leave_annual_minutes, leave_personal_minutes FROM employee_records WHERE tenant_id = $1 AND user_id = $2', [auth.tenantId, userId]);
    const { rows: [after] } = await db.query(
      `UPDATE employee_records SET leave_from = $3, leave_annual_minutes = $4, leave_personal_minutes = $5 WHERE tenant_id = $1 AND user_id = $2
       RETURNING leave_from, leave_annual_minutes, leave_personal_minutes`,
      [auth.tenantId, userId, from, Math.round(annualHours * 60), Math.round(personalHours * 60)]);
    await audit(db, auth, { action: 'update', entityId: userId, summary: `Set the leave balance of ${person.fullName} on ${from}`, before, after });
  });
  return balanceOf(auth, userId);
}
