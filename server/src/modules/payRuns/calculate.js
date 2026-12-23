// Works out a pay run (F6, F10): what each person on payroll earned, the tax kept back, and the super on top.
// Reads only. The same function shows a draft and prepares the payslips, so both always agree.
import { businessRule } from '../../lib/errors.js';
import { taxOn, yearStart } from './tax.js';

const WORKED = `floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes`;
const NAMES = { hours: 'Hours', annual: 'Annual leave', personal: 'Personal leave' };
const cents = (value) => Math.round(Number(value) * 100);
export const text = (value) => (value / 100).toFixed(2);

const PEOPLE = `
  SELECT u.id, u.full_name AS "fullName", r.tax_scale AS "taxScale", COALESCE(r.extra_tax, 0) AS "extraTax", r.super_fund AS "superFund"
    FROM memberships m JOIN users u ON u.id = m.user_id
    LEFT JOIN employee_records r ON r.tenant_id = m.tenant_id AND r.user_id = m.user_id
   WHERE m.tenant_id = $1 AND m.role IN ('supervisor', 'employee') AND COALESCE(m.employee_type, 'tfn') = 'tfn'`;

export async function isOnPayroll(db, tenantId, userId) {
  const { rowCount } = await db.query(`${PEOPLE} AND m.user_id = $2`, [tenantId, userId]);
  return rowCount > 0;
}

// The tax table and the super rate of the payday
async function rulesOn(db, payOn) {
  const { rows } = await db.query(
    `SELECT scale, below::text, a, b, effective_from AS "from", tax_setting('super_rate', $1::date) AS "superRate" FROM tax_scales s
      WHERE effective_from = (SELECT max(effective_from) FROM tax_scales WHERE effective_from <= $1::date) ORDER BY s.scale, s.below`, [payOn]);
  if (!rows.length) throw businessRule('NO_TAX_TABLE', 'Buildora has no tax table for this payday. Choose 1 July 2026 or later.');
  const tables = Map.groupBy(rows, (r) => r.scale);
  return { tables, superRate: Number(rows[0].superRate), taxTableFrom: rows[0].from, oldTable: rows[0].from < yearStart(payOn) };
}

export async function calculate(db, tenantId, run) {
  const period = [tenantId, run.firstDay, run.lastDay];
  const rules = await rulesOn(db, run.payOn);
  // One database client runs one query at a time
  const { rows: people } = await db.query(`${PEOPLE} ORDER BY u.full_name, u.id`, [tenantId]);
  // Approved and not paid yet: hours and paid leave, each with the rate of its own day
  const { rows: earned } = await db.query(
    `SELECT w.user_id AS "userId", w.kind, r.hourly_rate AS rate, sum(w.minutes)::int AS minutes, round(sum(w.minutes) * r.hourly_rate / 60, 2) AS amount, array_agg(w.id::text) AS ids
       FROM (
         SELECT t.user_id, 'hours' AS kind, t.work_date AS day, ${WORKED} AS minutes, t.id::text AS id FROM time_entries t
          WHERE t.tenant_id = $1 AND t.work_date BETWEEN $2 AND $3 AND t.approved_at IS NOT NULL AND t.payslip_id IS NULL AND t.worker_invoice_id IS NULL
         UNION ALL
         SELECT l.user_id, l.type, d.day, d.minutes, d.request_id || ' ' || d.day FROM leave_days d JOIN leave_requests l ON l.id = d.request_id
          WHERE d.tenant_id = $1 AND d.day BETWEEN $2 AND $3 AND l.status = 'approved' AND d.payslip_id IS NULL
       ) w
       LEFT JOIN LATERAL (
         SELECT hourly_rate FROM pay_rates WHERE tenant_id = $1 AND user_id = w.user_id AND effective_from <= w.day ORDER BY effective_from DESC LIMIT 1
       ) r ON true
      WHERE w.minutes > 0
      GROUP BY w.user_id, w.kind, r.hourly_rate
      ORDER BY array_position(ARRAY['hours', 'annual', 'personal'], w.kind), r.hourly_rate`, period);
  const { rows: extras } = await db.query(
    'SELECT id, user_id AS "userId", label, amount, with_super AS "withSuper" FROM pay_extras WHERE tenant_id = $1 AND pay_run_id = $2 ORDER BY created_at, id', [tenantId, run.id]);
  const { rows: claims } = await db.query(
    `SELECT id, user_id AS "userId", description, amount FROM expense_claims
      WHERE tenant_id = $1 AND status IN ('approved', 'delayed') ORDER BY submitted_on, id`, [tenantId]);
  // Paid before for the same period: tax is worked out on both together, or a second run would keep back too little
  const { rows: before } = await db.query(
    `SELECT s.user_id AS "userId", sum(s.gross) AS gross, sum(s.tax) AS tax FROM payslips s JOIN pay_runs p ON p.id = s.pay_run_id
      WHERE s.tenant_id = $1 AND p.first_day = $2 AND p.last_day = $3 AND p.id <> $4 GROUP BY s.user_id`, [...period, run.id]);
  const { rows: waiting } = await db.query(
    `SELECT t.user_id AS "userId", t.work_date < $2 AS older, t.approved_at IS NULL AS unapproved FROM time_entries t
      WHERE t.tenant_id = $1 AND t.work_date BETWEEN $2::date - 28 AND $3 AND t.payslip_id IS NULL AND t.worker_invoice_id IS NULL
        AND (t.work_date < $2 OR t.approved_at IS NULL)`, period);

  const of = (rows, person) => rows.filter((r) => r.userId === person.id);
  const payslips = [];
  const notReady = [];
  for (const person of people) {
    const work = of(earned, person);
    const extra = of(extras, person);
    const owed = of(claims, person);
    const refunds = run.includeClaims ? owed : [];
    if (!work.length && !extra.length && !refunds.length) continue;
    const missing = [work.some((w) => w.rate === null) && 'pay rate', !person.taxScale && 'tax setting'].filter(Boolean);
    if (missing.length) {
      notReady.push({ id: person.id, fullName: person.fullName, missing });
      continue;
    }
    const lines = [
      ...work.map((w) => ({ kind: w.kind, label: NAMES[w.kind], minutes: w.minutes, rate: w.rate, amount: w.amount, ids: w.ids })),
      ...extra.map((e) => ({ kind: 'extra', label: e.label, minutes: null, rate: null, amount: e.amount, id: e.id, withSuper: e.withSuper })),
      ...refunds.map((c) => ({ kind: 'claim', label: `Paid back: ${c.description.slice(0, 80)}`, minutes: null, rate: null, amount: c.amount, id: c.id })),
    ];
    const add = (list) => list.reduce((sum, l) => sum + cents(l.amount), 0);
    const gross = add(lines.filter((l) => l.kind !== 'claim'));
    const reimbursed = add(refunds);
    const [earlier] = of(before, person);
    const already = { gross: cents(earlier?.gross ?? 0), tax: cents(earlier?.tax ?? 0) };
    const together = taxOn(gross + already.gross, run.weeks, person.taxScale, rules.tables.get(person.taxScale)) + person.extraTax * run.weeks;
    const tax = Math.min(gross, Math.max(0, together * 100 - already.tax));
    const superBase = gross - add(extra.filter((e) => !e.withSuper));
    payslips.push({
      userId: person.id, fullName: person.fullName, taxScale: person.taxScale, superFund: person.superFund, lines, minutes: work.reduce((sum, w) => sum + (w.kind === 'hours' ? w.minutes : 0), 0),
      gross, tax, reimbursed, net: gross - tax + reimbursed, superAmount: Math.round((superBase * rules.superRate) / 100),
    });
  }
  const onPayroll = new Set(people.map((p) => p.id));
  const count = (rows) => new Set(rows.map((r) => r.userId).filter((id) => onPayroll.has(id))).size;
  return {
    people, payslips, notReady, superRate: rules.superRate, taxTableFrom: rules.taxTableFrom, oldTable: rules.oldTable,
    claimCount: claims.filter((c) => onPayroll.has(c.userId)).length,
    unapprovedPeople: count(waiting.filter((w) => w.unapproved && !w.older)),
    olderPeople: count(waiting.filter((w) => w.older)),
  };
}

export const totalsOf = (payslips) => Object.fromEntries(
  ['gross', 'tax', 'reimbursed', 'net', 'superAmount'].map((key) => [key, text(payslips.reduce((sum, p) => sum + p[key], 0))]));
