// Pay runs (F6): a draft is worked out live; finalising it writes the payslips and stamps what was paid.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal, weekStart } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { applyMove } from '../payments/payments.service.js';
import { numberText } from './runNumber.js';
import { superDueOn } from './superDue.js';
import { calculate, isOnPayroll, text, totalsOf } from './calculate.js';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'pay_run', ...entry });
const invalid = (field, message) => errors.validation({ [field]: message });

const RUN = `r.id, r.run_number AS n, r.first_day AS "firstDay", r.last_day AS "lastDay", r.weeks, r.pay_on AS "payOn", r.include_claims AS "includeClaims", r.status, r.finalised_at AS "finalisedAt", r.super_paid_on AS "superPaidOn"`;

export async function list(auth, { limit, offset }) {
  const { rows } = await query(
    `SELECT ${RUN}, count(s.id)::int AS people, sum(s.gross) AS gross, sum(s.tax) AS tax, sum(s.net) AS net, sum(s.super_amount) AS "superAmount"
       FROM pay_runs r LEFT JOIN payslips s ON s.pay_run_id = r.id
      WHERE r.tenant_id = $1 GROUP BY r.id ORDER BY r.status = 'draft' DESC, r.first_day DESC, r.run_number DESC LIMIT $2 OFFSET $3`,
    [auth.tenantId, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map(({ n, ...r }) => ({ ...r, number: numberText(n), superDueOn: superDueOn(r.payOn) })), hasMore: page.hasMore };
}

async function findRun(db, auth, id, lock = '') {
  const { rows: [run] } = await db.query(
    `SELECT ${RUN}, u.full_name AS "finalisedBy" FROM pay_runs r LEFT JOIN users u ON u.id = r.finalised_by WHERE r.tenant_id = $1 AND r.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!run) throw errors.notFound('Pay run');
  return { ...run, number: numberText(run.n) };
}
async function lockDraft(db, auth, id) {
  const run = await findRun(db, auth, id, 'FOR UPDATE OF r');
  if (run.status !== 'draft') throw businessRule('ALREADY_FINALISED', 'This pay run is finalised, so it can no longer change. Refresh the page.');
  return run;
}

async function savedPayslips(auth, id) {
  const { rows } = await query(
    `SELECT s.id, s.user_id AS "userId", s.worker_name AS "fullName", s.tax_scale AS "taxScale", s.gross, s.tax, s.reimbursed, s.net, s.super_rate AS "superRate", s.super_amount AS "superAmount", COALESCE(s.super_fund, e.super_fund) AS "superFund",
            (SELECT json_agg(json_build_object('kind', l.kind, 'label', l.label, 'minutes', l.minutes, 'rate', l.hourly_rate::text, 'amount', l.amount::text) ORDER BY l.sort_order)
               FROM payslip_lines l WHERE l.payslip_id = s.id) AS lines
       FROM payslips s LEFT JOIN employee_records e ON e.tenant_id = s.tenant_id AND e.user_id = s.user_id WHERE s.tenant_id = $1 AND s.pay_run_id = $2 ORDER BY s.worker_name, s.id`, [auth.tenantId, id]);
  return rows;
}
const MONEY = ['gross', 'tax', 'reimbursed', 'net', 'superAmount'];
const inCents = (p) => ({ ...p, ...Object.fromEntries(MONEY.map((k) => [k, Math.round(Number(p[k]) * 100)])) });
const asText = (p) => ({ ...p, ...Object.fromEntries(MONEY.map((k) => [k, text(p[k])])) });

export async function get(auth, id) {
  const { n: _, ...run } = await findRun({ query }, auth, id);
  if (run.status === 'finalised') {
    const payslips = await savedPayslips(auth, id);
    return { ...run, superDueOn: superDueOn(run.payOn), payslips, totals: totalsOf(payslips.map(inCents)), superRate: Number(payslips[0].superRate) };
  }
  const { people, payslips, ...rest } = await calculate({ query }, auth.tenantId, run);
  return {
    ...run, ...rest, totals: totalsOf(payslips),
    payslips: payslips.map((p) => asText({ ...p, lines: p.lines.map(({ ids: _ids, ...line }) => line) })),
    people: people.map(({ id: userId, fullName }) => ({ id: userId, fullName })),
  };
}

export async function create(auth, { firstDay: anyDay, weeks, payOn }) {
  const firstDay = weekStart(anyDay);
  const lastDay = addDays(firstDay, weeks * 7 - 1);
  const today = todayLocal();
  if (firstDay > today) throw invalid('firstDay', 'This week has not started yet');
  if (firstDay < addDays(today, -365)) throw invalid('firstDay', 'Choose a week in the last year');
  if (payOn < firstDay) throw invalid('payOn', 'The payday is before the first day of the hours');
  if (payOn > addDays(today, 31)) throw invalid('payOn', 'Choose a day in the next month');
  if (payOn < addDays(today, -365)) throw invalid('payOn', 'Choose a day in the last year');
  const id = await withTransaction(async (db) => {
    // One new run at a time for this business, so numbers and periods can never clash
    await db.query('SELECT 1 FROM tenants WHERE id = $1 FOR UPDATE', [auth.tenantId]);
    const { rows: others } = await db.query(
      `SELECT ${RUN} FROM pay_runs r WHERE r.tenant_id = $1 AND r.first_day <= $3 AND r.last_day >= $2 ORDER BY r.status, r.run_number`, [auth.tenantId, firstDay, lastDay]);
    const draft = others.find((r) => r.status === 'draft');
    if (draft) throw conflict('DRAFT_EXISTS', `${numberText(draft.n)} is still a draft for these days. Finish it or delete it first.`);
    // Tax depends on the whole period, so a second run for the same days must have the same length
    const other = others.find((r) => r.firstDay !== firstDay || r.weeks !== weeks);
    if (other) throw invalid('firstDay', `${numberText(other.n)} already covers some of these days. Choose the same weeks as that run, or other weeks.`);
    const { rows: [run] } = await db.query(
      `INSERT INTO pay_runs (tenant_id, run_number, first_day, weeks, pay_on, created_by)
       SELECT $1, coalesce(max(run_number), 0) + 1, $2, $3, $4, $5 FROM pay_runs WHERE tenant_id = $1 RETURNING id, run_number`,
      [auth.tenantId, firstDay, weeks, payOn, auth.userId]);
    // Stops here when there is no tax table for this payday
    await calculate(db, auth.tenantId, { id: run.id, firstDay, lastDay, weeks, payOn, includeClaims: false });
    await audit(db, auth, { action: 'create', entityId: run.id, summary: `Started pay run ${numberText(run.run_number)}, ${firstDay} to ${lastDay}`, after: { firstDay, lastDay, payOn } });
    return run.id;
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const run = await lockDraft(db, auth, id);
    await db.query('DELETE FROM pay_runs WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted the draft pay run ${run.number}`, before: { firstDay: run.firstDay, lastDay: run.lastDay, payOn: run.payOn } });
  });
}

export async function setClaims(auth, id, { includeClaims }) {
  await withTransaction(async (db) => {
    await lockDraft(db, auth, id);
    await db.query('UPDATE pay_runs SET include_claims = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, includeClaims]);
  });
  return get(auth, id);
}

export async function addExtra(auth, id, { userId, label, amount, withSuper }) {
  await withTransaction(async (db) => {
    const run = await lockDraft(db, auth, id);
    if (!(await isOnPayroll(db, auth.tenantId, userId))) throw invalid('userId', 'Choose a person on payroll');
    await db.query('INSERT INTO pay_extras (tenant_id, pay_run_id, user_id, label, amount, with_super) VALUES ($1, $2, $3, $4, $5, $6)', [auth.tenantId, id, userId, label, amount, withSuper]);
    const { rows: [who] } = await db.query('SELECT full_name AS name FROM users WHERE id = $1', [userId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Added ${label} ($${Number(amount).toFixed(2)}) for ${who.name} to ${run.number}` });
  });
  return get(auth, id);
}

export async function removeExtra(auth, id, extraId) {
  await withTransaction(async (db) => {
    const run = await lockDraft(db, auth, id);
    const { rows: [extra] } = await db.query(
      `DELETE FROM pay_extras e USING users u WHERE u.id = e.user_id AND e.tenant_id = $1 AND e.pay_run_id = $2 AND e.id = $3 RETURNING e.label, e.amount, u.full_name AS name`, [auth.tenantId, id, extraId]);
    if (!extra) throw errors.notFound('Extra');
    await audit(db, auth, { action: 'update', entityId: id, summary: `Removed ${extra.label} ($${extra.amount}) of ${extra.name} from ${run.number}` });
  });
  return get(auth, id);
}

const period = (run) => `${dayText(run.firstDay)} to ${dayText(run.lastDay)}`;

// Everyone on payroll, always in the same order: the lock that approving hours and leave also takes
const lockPeople = (db, auth) => db.query(
  `SELECT 1 FROM memberships WHERE tenant_id = $1 AND role IN ('supervisor', 'employee') ORDER BY user_id FOR UPDATE`, [auth.tenantId]);

async function moveClaim(db, auth, claimId, action, input) {
  const { rows: [claim] } = await db.query(
    `SELECT c.id, c.status, c.submitted_on AS "submittedOn", c.user_id AS "userId", c.amount AS total, c.description, u.full_name AS name
       FROM expense_claims c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = $1 AND c.id = $2 FOR UPDATE OF c`, [auth.tenantId, claimId]);
  const what = claim.description.slice(0, 80);
  await applyMove(db, auth, 'claim', { ...claim, name: `Your claim "${what}"`, fullName: `Claim "${what}" of ${claim.name}` }, action, input);
}

export async function finalise(auth, id, seen) {
  await withTransaction(async (db) => {
    await lockPeople(db, auth);
    const run = await lockDraft(db, auth, id);
    // Claims wait too, so none is paid by hand at the same moment
    await db.query(`SELECT 1 FROM expense_claims WHERE tenant_id = $1 AND status IN ('approved', 'delayed') ORDER BY id FOR UPDATE`, [auth.tenantId]);
    const { payslips, superRate } = await calculate(db, auth.tenantId, run);
    if (!payslips.length) throw businessRule('NOTHING_TO_PAY', 'There is nobody to pay in this run yet.');
    const totals = totalsOf(payslips);
    if (totals.gross !== seen.gross || totals.net !== seen.net) throw conflict('PAY_CHANGED', 'Something changed while you were looking. Check the new amounts, then finalise.');
    const { rows: [employer] } = await db.query('SELECT business_name AS name, abn FROM tenants WHERE id = $1', [auth.tenantId]);
    const today = todayLocal();
    for (const p of payslips) {
      const { rows: [{ id: slipId }] } = await db.query(
        `INSERT INTO payslips (tenant_id, pay_run_id, user_id, worker_name, employer_name, employer_abn, tax_scale, gross, tax, reimbursed, net, super_rate, super_amount, super_fund)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
        [auth.tenantId, id, p.userId, p.fullName, employer.name, employer.abn || null, p.taxScale, text(p.gross), text(p.tax), text(p.reimbursed), text(p.net), superRate, text(p.superAmount), p.superFund]);
      await db.query(
        `INSERT INTO payslip_lines (payslip_id, sort_order, kind, label, minutes, hourly_rate, amount)
         SELECT $1, l.n, l.kind, l.label, l.minutes, l.rate, l.amount
           FROM jsonb_to_recordset($2::jsonb) AS l(n int, kind text, label text, minutes int, rate numeric, amount numeric)`,
        [slipId, JSON.stringify(p.lines.map(({ kind, label, minutes, rate, amount }, i) => ({ n: i + 1, kind, label, minutes, rate, amount })))]);
      const ids = (isLeave) => p.lines.filter((l) => l.ids && (l.kind !== 'hours') === isLeave).flatMap((l) => l.ids);
      await db.query('UPDATE time_entries SET payslip_id = $2 WHERE tenant_id = $1 AND id = ANY($3::uuid[])', [auth.tenantId, slipId, ids(false)]);
      await db.query(`UPDATE leave_days SET payslip_id = $2 WHERE tenant_id = $1 AND request_id || ' ' || day = ANY($3)`, [auth.tenantId, slipId, ids(true)]);
      for (const claim of p.lines.filter((l) => l.kind === 'claim')) {
        await moveClaim(db, auth, claim.id, 'pay', { paidOn: today, reference: run.number });
        await db.query('UPDATE expense_claims SET payslip_id = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, claim.id, slipId]);
      }
      await notify(db, { tenantId: auth.tenantId, userIds: [p.userId], kind: 'pay', link: `/payslips/${slipId}`, title: 'Your payslip is ready', body: `${period(run)}. Payday: ${dayText(run.payOn)}` });
    }
    await db.query(`UPDATE pay_runs SET status = 'finalised', finalised_at = now(), finalised_by = $3 WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id, auth.userId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Finalised pay run ${run.number} for ${payslips.length} ${payslips.length === 1 ? 'person' : 'people'}`,
      before: { status: 'draft' }, after: { status: 'finalised', ...totals } });
  });
  return get(auth, id);
}

// Buildora does not move money: the office says when it sent the super to the funds
export async function setSuper(auth, id, { paidOn }) {
  await withTransaction(async (db) => {
    const run = await findRun(db, auth, id, 'FOR UPDATE OF r');
    if (run.status !== 'finalised') throw businessRule('NOT_FINALISED', 'Finalise the pay run first.');
    if (paidOn && paidOn > todayLocal()) throw invalid('paidOn', 'Choose today or an earlier date');
    if (paidOn && paidOn < run.firstDay) throw invalid('paidOn', 'This is before the first day of the pay run');
    await db.query('UPDATE pay_runs SET super_paid_on = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, paidOn]);
    await audit(db, auth, { action: 'update', entityId: id, summary: paidOn ? `Marked the super of ${run.number} as paid` : `Marked the super of ${run.number} as not paid`,
      before: { superPaidOn: run.superPaidOn }, after: { superPaidOn: paidOn } });
  });
  return get(auth, id);
}

// For a mistake found before the money is sent: back to a draft, and everything can be corrected
export async function reopen(auth, id, { reason }) {
  await withTransaction(async (db) => {
    // The same order as creating and finalising: the business, the people, then the run
    await db.query('SELECT 1 FROM tenants WHERE id = $1 FOR UPDATE', [auth.tenantId]);
    await lockPeople(db, auth);
    const run = await findRun(db, auth, id, 'FOR UPDATE OF r');
    if (run.status !== 'finalised') throw businessRule('NOT_FINALISED', 'This pay run is already a draft. Refresh the page.');
    // The tax of a later run for the same days was worked out with this one
    const { rows: [later] } = await db.query(
      'SELECT run_number AS n FROM pay_runs WHERE tenant_id = $1 AND first_day = $2 AND run_number > $3 ORDER BY run_number DESC LIMIT 1', [auth.tenantId, run.firstDay, run.n]);
    if (later) throw businessRule('LATER_RUN', `${numberText(later.n)} pays the same weeks and was worked out after this one. Reopen or delete that one first.`);
    const { rows: claims } = await db.query(
      `UPDATE expense_claims SET payslip_id = NULL WHERE tenant_id = $1 AND payslip_id IN (SELECT id FROM payslips WHERE pay_run_id = $2) RETURNING id`, [auth.tenantId, id]);
    for (const claim of claims) await moveClaim(db, auth, claim.id, 'undo-pay', {});
    for (const table of ['time_entries', 'leave_days']) {
      await db.query(`UPDATE ${table} SET payslip_id = NULL WHERE tenant_id = $1 AND payslip_id IN (SELECT id FROM payslips WHERE pay_run_id = $2)`, [auth.tenantId, id]);
    }
    const { rows: slips } = await db.query('DELETE FROM payslips WHERE tenant_id = $1 AND pay_run_id = $2 RETURNING id, user_id', [auth.tenantId, id]);
    // Their "payslip is ready" would open nothing now
    await db.query('DELETE FROM notifications WHERE tenant_id = $1 AND link = ANY($2)', [auth.tenantId, slips.map((s) => `/payslips/${s.id}`)]);
    await notify(db, { tenantId: auth.tenantId, userIds: slips.map((s) => s.user_id), kind: 'pay', link: '/payslips', title: 'Your office is correcting your payslip', body: `${period(run)}. You get a new one soon.` });
    await db.query(`UPDATE pay_runs SET status = 'draft', finalised_at = NULL, finalised_by = NULL, super_paid_on = NULL WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id]);
    // The corrected run gets its own super reminders
    await db.query(`DELETE FROM payroll_reminders WHERE tenant_id = $1 AND kind IN ('super_due', 'super_late') AND about = $2`, [auth.tenantId, id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Reopened pay run ${run.number}: ${reason}`, before: { status: 'finalised' }, after: { status: 'draft' } });
  });
  return get(auth, id);
}

// One row per person, for the accountant or for software that reports to the ATO (Single Touch Payroll)
export async function csv(auth, id) {
  const run = await get(auth, id);
  if (run.status !== 'finalised') throw businessRule('NOT_FINALISED', 'Finalise the pay run first.');
  // A spreadsheet would run a text that starts like a formula, so those get an apostrophe
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const rows = [
    ['Pay run', 'First day', 'Last day', 'Payday', 'Employee', 'Gross pay', 'Tax withheld', 'Claims paid back', 'Net pay', 'Super', 'Super fund'],
    ...run.payslips.map((p) => [run.number, run.firstDay, run.lastDay, run.payOn, p.fullName, p.gross, p.tax, p.reimbursed, p.net, p.superAmount, p.superFund]),
  ];
  // The first character tells Excel that names can have accents
  return { fileName: `${run.number}.csv`, file: `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n` };
}
