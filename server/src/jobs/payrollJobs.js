// Payroll reminders for the office (F9), on weekdays from 8 am to 5 pm. Each is claimed in the database
// together with its notification, so it is given exactly once, even with two servers.
import { query, withTransaction } from '../db/pool.js';
import { addBusinessDays, addDays, dayText, hourLocal, isWeekend, todayLocal, weekStart } from '../lib/dates.js';
import { notify, officeIds } from '../lib/notify.js';
import { numberText } from '../modules/payRuns/runNumber.js';
import { superDueOn } from '../modules/payRuns/superDue.js';

const people = (n) => (n === 1 ? '1 person' : `${n} people`);
const TFN = `COALESCE(m.employee_type, 'tfn') = 'tfn'`;

// Returns true when this reminder was not given before
async function remind({ tenantId, kind, about, title, body, link }) {
  return withTransaction(async (db) => {
    const { rowCount } = await db.query('INSERT INTO payroll_reminders (tenant_id, kind, about) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [tenantId, kind, about]);
    if (!rowCount) return false;
    await notify(db, { tenantId, userIds: await officeIds(db, tenantId, 'payroll'), kind: 'payroll_reminder', title, body: body.slice(0, 500), link });
    return true;
  });
}

// One business that fails must not stop the others
async function each(rows, job) {
  let given = 0;
  for (const row of rows) {
    try {
      if (await job(row)) given += 1;
    } catch (err) {
      console.error(`Payroll reminder for ${row.tenantId} failed: ${err.message}`);
    }
  }
  return given;
}

// Last week: hours nobody approved, and people who were rostered but have no hours and no leave
async function timesheets(tenantId, today) {
  const week = addDays(weekStart(today), -7);
  const { rows } = await query(
    `SELECT t.id AS "tenantId",
            (SELECT count(DISTINCT e.user_id)::int FROM time_entries e WHERE e.tenant_id = t.id AND e.work_date BETWEEN $2 AND $3 AND e.approved_at IS NULL) AS waiting,
            ARRAY(SELECT DISTINCT u.full_name FROM roster_shifts s
                    JOIN memberships m ON m.tenant_id = s.tenant_id AND m.user_id = s.user_id AND m.status = 'active'
                    JOIN users u ON u.id = s.user_id
                   WHERE s.tenant_id = t.id AND s.work_date BETWEEN $2 AND $3
                     AND NOT EXISTS (SELECT 1 FROM time_entries e WHERE e.tenant_id = t.id AND e.user_id = s.user_id AND e.work_date BETWEEN $2 AND $3)
                     AND NOT EXISTS (SELECT 1 FROM leave_requests l WHERE l.tenant_id = t.id AND l.user_id = s.user_id AND l.status = 'approved' AND s.work_date BETWEEN l.first_day AND l.last_day)
                   ORDER BY 1) AS missing
       FROM tenants t
      WHERE t.status = 'active' AND ($1::uuid IS NULL OR t.id = $1)
        AND NOT EXISTS (SELECT 1 FROM payroll_reminders r WHERE r.tenant_id = t.id AND r.kind = 'timesheets' AND r.about = $2::date::text)`,
    [tenantId, week, addDays(week, 6)]);
  return each(rows.filter((r) => r.waiting || r.missing.length), (r) => remind({
    tenantId: r.tenantId, kind: 'timesheets', about: week, link: `/timesheets?week=${week}`, title: 'Check last week’s timesheets',
    body: [r.waiting && `${people(r.waiting)} ${r.waiting === 1 ? 'has' : 'have'} hours to approve.`, r.missing.length && `Rostered but no hours: ${r.missing.join(', ')}.`].filter(Boolean).join(' '),
  }));
}

// The next pay run follows the rhythm of the last one: the same length, and the same days between the hours and the payday
async function payRuns(tenantId, today) {
  const { rows } = await query(
    `SELECT n.*, (SELECT r.id FROM pay_runs r WHERE r.tenant_id = n."tenantId" AND r.status = 'draft' AND r.first_day <= n."lastDay" AND r.last_day >= n."firstDay" LIMIT 1) AS "draftId"
       FROM (
         SELECT DISTINCT ON (r.tenant_id) r.tenant_id AS "tenantId", r.last_day + 1 AS "firstDay", r.last_day + r.weeks * 7 AS "lastDay", r.pay_on + r.weeks * 7 AS "payOn"
           FROM pay_runs r JOIN tenants t ON t.id = r.tenant_id AND t.status = 'active'
          WHERE r.status = 'finalised' AND ($1::uuid IS NULL OR r.tenant_id = $1)
          ORDER BY r.tenant_id, r.last_day DESC, r.run_number DESC
       ) n
      WHERE n."lastDay" < $2 AND n."payOn" <= $2::date + 1
        -- Nobody worked and nobody had paid leave, for example over Christmas: nothing to remind of
        AND (EXISTS (SELECT 1 FROM time_entries e JOIN memberships m ON m.tenant_id = e.tenant_id AND m.user_id = e.user_id AND ${TFN}
                      WHERE e.tenant_id = n."tenantId" AND e.work_date BETWEEN n."firstDay" AND n."lastDay" AND e.payslip_id IS NULL AND e.worker_invoice_id IS NULL)
          OR EXISTS (SELECT 1 FROM leave_days d JOIN leave_requests l ON l.id = d.request_id AND l.status = 'approved'
                      WHERE d.tenant_id = n."tenantId" AND d.day BETWEEN n."firstDay" AND n."lastDay" AND d.payslip_id IS NULL))`,
    [tenantId, today]);
  return each(rows, (r) => remind({
    tenantId: r.tenantId, kind: 'pay_run', about: r.firstDay, link: r.draftId ? `/payroll/${r.draftId}` : '/payroll', title: 'Time for the next pay run',
    body: `${dayText(r.firstDay)} to ${dayText(r.lastDay)}. Payday: ${dayText(r.payOn)}.${r.draftId ? ' It is still a draft.' : ''}`,
  }));
}

// Three business days before super has to be in the funds, and again when that day has passed
async function superPayments(tenantId, today) {
  const { rows } = await query(
    `SELECT r.id, r.tenant_id AS "tenantId", r.run_number AS n, r.pay_on AS "payOn", sum(s.super_amount) AS amount
       FROM pay_runs r JOIN tenants t ON t.id = r.tenant_id AND t.status = 'active' JOIN payslips s ON s.pay_run_id = r.id
      WHERE r.status = 'finalised' AND r.super_paid_on IS NULL AND r.pay_on BETWEEN $2::date - 60 AND $2 AND ($1::uuid IS NULL OR r.tenant_id = $1)
      GROUP BY r.id HAVING sum(s.super_amount) > 0`, [tenantId, today]);
  return each(rows, (r) => {
    const due = superDueOn(r.payOn);
    if (today < addBusinessDays(r.payOn, 4)) return false;
    const late = today > due;
    return remind({
      tenantId: r.tenantId, kind: late ? 'super_late' : 'super_due', about: r.id, link: `/payroll/${r.id}`,
      title: late ? `Super of ${numberText(r.n)} is late` : `Pay the super of ${numberText(r.n)}`,
      body: late ? `$${r.amount} had to reach the funds by ${dayText(due)}. If you paid it, mark it in the pay run.` : `$${r.amount} has to reach the funds by ${dayText(due)}. A payment can take a few days to arrive.`,
    });
  });
}

// tenantId limits the run to one business (used by tests)
export async function runPayrollJobs({ now = new Date(), tenantId = null } = {}) {
  const today = todayLocal(now);
  const hour = hourLocal(now);
  if (isWeekend(today) || hour < 8 || hour >= 17) return { payrollReminders: 0 };
  return { payrollReminders: (await timesheets(tenantId, today)) + (await payRuns(tenantId, today)) + (await superPayments(tenantId, today)) };
}
