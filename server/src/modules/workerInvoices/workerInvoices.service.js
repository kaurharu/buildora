// Invoices from ABN workers (F3, F4): approved hours × the rate of each day, sent to the office.
import { query, withTransaction } from '../../db/pool.js';
import { isValidAbn } from '../../lib/abn.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal } from '../../lib/dates.js';
import { AppError, businessRule, conflict, errors } from '../../lib/errors.js';
import { gstRateToday } from '../../lib/gst.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { invoicePdf } from '../invoices/invoicePdf.js';
import { NAMES, nextState } from '../payments/moves.js';

export const STATUSES = Object.keys(NAMES);
const OPEN = `i.status IN ('submitted', 'approved', 'delayed')`;
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const numberText = (n) => `INV-${String(n).padStart(4, '0')}`;
const isWorker = (auth) => auth.role === 'employee';
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'worker_invoice', ...entry });

const WORKED = `floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes`;

async function findSeller(db, auth, lock = '') {
  const { rows: [seller] } = await db.query(
    `SELECT u.full_name AS "fullName", coalesce(nullif(m.business_name, ''), u.full_name) AS name, m.abn, m.business_address AS address, m.gst_registered AS "gstRegistered",
            b.business_name AS "buyerName", b.abn AS "buyerAbn"
       FROM memberships m JOIN users u ON u.id = m.user_id JOIN tenants b ON b.id = m.tenant_id
      WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.employee_type = 'abn' ${lock}`,
    [auth.tenantId, auth.userId],
  );
  if (!seller) throw new AppError(403, 'FORBIDDEN', 'Invoices are for ABN workers. Your hours are paid on your payslip.');
  return seller;
}

// Approved visits that are on no invoice yet, each with the rate of its own day
async function billableHours(db, auth, lock = '') {
  const { rows } = await db.query(
    `SELECT t.id, t.work_date AS day, t.project_id AS "projectId", p.name AS "projectName", ${WORKED} AS minutes, r.hourly_rate AS rate,
            round((${WORKED}) * r.hourly_rate / 60, 2) AS amount
       FROM time_entries t
       JOIN projects p ON p.id = t.project_id
       LEFT JOIN LATERAL (
         SELECT hourly_rate FROM pay_rates WHERE tenant_id = t.tenant_id AND user_id = t.user_id AND effective_from <= t.work_date
          ORDER BY effective_from DESC LIMIT 1
       ) r ON true
      WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.approved_at IS NOT NULL AND t.worker_invoice_id IS NULL AND ${WORKED} > 0
      ORDER BY t.clocked_in_at ${lock}`,
    [auth.tenantId, auth.userId],
  );
  return rows;
}

async function priced(db, auth, seller, lock) {
  const all = await billableHours(db, auth, lock);
  const hours = all.filter((h) => h.rate !== null);
  const gstRate = seller.gstRegistered ? await gstRateToday() : 0;
  // Whole cents, so nothing is lost to rounding on the way
  const subtotal = hours.reduce((sum, h) => sum + Math.round(Number(h.amount) * 100), 0);
  const gst = Math.round((subtotal * gstRate) / 100);
  const text = (cents) => (cents / 100).toFixed(2);
  return { hours, withoutRate: all.length - hours.length, gstRate, subtotal: text(subtotal), gst: text(gst), total: text(subtotal + gst) };
}

export async function ready(auth) {
  const seller = await findSeller({ query }, auth);
  const [bill, { rows: [waiting] }, { rows: [last] }] = await Promise.all([
    priced({ query }, auth, seller),
    query(`SELECT COALESCE(sum(${WORKED}), 0)::int AS minutes FROM time_entries t WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.approved_at IS NULL AND t.clocked_out_at IS NOT NULL`,
      [auth.tenantId, auth.userId]),
    query('SELECT payment_details FROM worker_invoices WHERE tenant_id = $1 AND user_id = $2 ORDER BY invoice_number DESC LIMIT 1', [auth.tenantId, auth.userId]),
  ]);
  return { ...bill, hasAbn: isValidAbn(seller.abn), waitingMinutes: waiting.minutes, paymentDetails: last?.payment_details ?? '', dueOn: addDays(todayLocal(), 14) };
}

export async function submit(auth, { total, dueOn, paymentDetails, note }) {
  const today = todayLocal();
  if (dueOn < today) throw errors.validation({ dueOn: 'Choose today or a later date' });
  const id = await withTransaction(async (db) => {
    // The same lock as the office takes to change or approve hours, so both wait for each other
    const seller = await findSeller(db, auth, 'FOR UPDATE OF m');
    if (!isValidAbn(seller.abn)) throw businessRule('ABN_MISSING', 'An invoice needs your ABN. Add it in My profile, Business.');
    const bill = await priced(db, auth, seller, 'FOR UPDATE OF t');
    if (!bill.hours.length) throw businessRule('NOTHING_TO_INVOICE', 'There are no approved hours to invoice.');
    if (bill.total !== total) throw conflict('HOURS_CHANGED', 'Your approved hours changed while you were looking. Check the new total, then send it.');
    const { rows: [invoice] } = await db.query(
      `INSERT INTO worker_invoices (tenant_id, user_id, invoice_number, submitted_on, due_on, payment_details, note,
                                    seller_name, seller_abn, seller_address, buyer_name, buyer_abn, gst_rate, subtotal, gst, total)
       SELECT $1, $2, coalesce(max(invoice_number), 0) + 1, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
         FROM worker_invoices WHERE tenant_id = $1 AND user_id = $2
       RETURNING id, invoice_number`,
      [auth.tenantId, auth.userId, today, dueOn, paymentDetails, note, seller.name, seller.abn, seller.address, seller.buyerName, seller.buyerAbn,
        bill.gstRate, bill.subtotal, bill.gst, bill.total],
    );
    await db.query(
      `INSERT INTO worker_invoice_lines (tenant_id, invoice_id, sort_order, work_date, project_id, project_name, minutes, hourly_rate, amount)
       SELECT $1, $2, h.n, h.day, h."projectId", h."projectName", h.minutes, h.rate, h.amount
         FROM jsonb_to_recordset($3::jsonb) AS h(n int, day date, "projectId" uuid, "projectName" text, minutes int, rate numeric, amount numeric)`,
      [auth.tenantId, invoice.id, JSON.stringify(bill.hours.map((h, i) => ({ ...h, n: i + 1 })))],
    );
    await db.query('UPDATE time_entries SET worker_invoice_id = $1 WHERE id = ANY($2)', [invoice.id, bill.hours.map((h) => h.id)]);
    await addEvent(db, auth, invoice.id, { status: 'submitted' });
    const number = numberText(invoice.invoice_number);
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId), kind: 'invoice', link: `/worker-invoices/${invoice.id}`,
      title: `Invoice from ${seller.fullName}`, body: `${number} · ${AUD.format(bill.total)} · pay by ${dayText(dueOn)}` });
    await audit(db, auth, { action: 'create', entityId: invoice.id, summary: `${seller.fullName} sent invoice ${number}`, after: { total: bill.total, dueOn, visits: bill.hours.length } });
    return invoice.id;
  });
  return get(auth, id);
}

const addEvent = (db, auth, id, { status, onDate = null, reference = null, reason = null }) => db.query(
  'INSERT INTO payment_events (tenant_id, worker_invoice_id, status, on_date, reference, reason, actor_id) VALUES ($1, $2, $3, $4, $5, $6, $7)',
  [auth.tenantId, id, status, onDate, reference, reason, auth.userId]);
// A rejected or withdrawn invoice gives its hours back, so they can go on a new one
const freeHours = (db, auth, id) => db.query('UPDATE time_entries SET worker_invoice_id = NULL WHERE tenant_id = $1 AND worker_invoice_id = $2', [auth.tenantId, id]);

// ---------- Reading: a worker sees their own, the office sees all ----------

const SELECT = `
  SELECT i.id, i.user_id AS "userId", u.full_name AS "workerName", i.invoice_number AS n, i.status, i.submitted_on AS "submittedOn", i.due_on AS "dueOn", i.withdrawn_on AS "withdrawnOn",
         i.status_reason AS reason, i.rejected_on AS "rejectedOn", i.expected_on AS "expectedOn", i.paid_on AS "paidOn", i.payment_reference AS reference,
         i.payment_details AS "paymentDetails", i.note, i.seller_name AS "sellerName", i.seller_abn AS "sellerAbn", i.seller_address AS "sellerAddress",
         i.buyer_name AS "buyerName", i.gst_rate::float8 AS "gstRate", i.subtotal, i.gst, i.total
    FROM worker_invoices i JOIN users u ON u.id = i.user_id
   WHERE i.tenant_id = $1 AND ($2::uuid IS NULL OR i.user_id = $2)`;
const scope = (auth) => [auth.tenantId, isWorker(auth) ? auth.userId : null];
const view = ({ n, ...invoice }) => ({ ...invoice, number: numberText(n), title: invoice.gstRate > 0 ? 'Tax invoice' : 'Invoice', overdue: ['submitted', 'approved', 'delayed'].includes(invoice.status) && (invoice.expectedOn ?? invoice.dueOn) < todayLocal() });

export async function list(auth, { status, limit, offset }) {
  if (isWorker(auth)) await findSeller({ query }, auth);
  // The office pays the most urgent one first; everything that is done comes after it, newest first
  const order = isWorker(auth) ? 'i.invoice_number DESC' : `${OPEN} DESC, CASE WHEN ${OPEN} THEN coalesce(i.expected_on, i.due_on) END, i.submitted_on DESC, i.created_at DESC`;
  const { rows } = await query(`${SELECT} AND ($3::text IS NULL OR i.status = $3) ORDER BY ${order}, i.id LIMIT $4 OFFSET $5`, [...scope(auth), status, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map(view), hasMore: page.hasMore };
}

export async function get(auth, id) {
  const { rows: [invoice] } = await query(`${SELECT} AND i.id = $3`, [...scope(auth), id]);
  if (!invoice) throw errors.notFound('Invoice');
  const { rows: lines } = await query(
    `SELECT work_date AS day, project_name AS "projectName", minutes, hourly_rate AS rate, amount FROM worker_invoice_lines WHERE tenant_id = $1 AND invoice_id = $2 ORDER BY sort_order`,
    [auth.tenantId, id]);
  const { rows: events } = await query(
    `SELECT e.id, e.status, e.on_date AS "onDate", e.reference, e.reason, e.created_at AS at, u.full_name AS "by"
       FROM payment_events e JOIN users u ON u.id = e.actor_id WHERE e.tenant_id = $1 AND e.worker_invoice_id = $2 ORDER BY e.id`,
    [auth.tenantId, id]);
  return { ...view(invoice), lines, events };
}

// A mistake: the invoice keeps its number, and its hours can go on a new one
export async function withdraw(auth, id) {
  await withTransaction(async (db) => {
    const seller = await findSeller(db, auth, 'FOR UPDATE OF m');
    const { rows: [invoice] } = await db.query('SELECT status, invoice_number, total FROM worker_invoices WHERE tenant_id = $1 AND user_id = $2 AND id = $3 FOR UPDATE', [auth.tenantId, auth.userId, id]);
    if (!invoice) throw errors.notFound('Invoice');
    if (invoice.status !== 'submitted') throw businessRule('INVOICE_CHANGED', 'This invoice can no longer be withdrawn. Refresh the page.');
    await db.query(`UPDATE worker_invoices SET status = 'withdrawn', withdrawn_on = $2 WHERE id = $1`, [id, todayLocal()]);
    await freeHours(db, auth, id);
    await addEvent(db, auth, id, { status: 'withdrawn' });
    const number = numberText(invoice.invoice_number);
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId), kind: 'invoice', link: `/worker-invoices/${id}`,
      title: `${seller.fullName} withdrew ${number}`, body: 'You do not need to pay it.' });
    await audit(db, auth, { action: 'update', entityId: id, summary: `${seller.fullName} withdrew invoice ${number}`, before: { status: 'submitted' }, after: { status: 'withdrawn' } });
  });
  return get(auth, id);
}

// ---------- The office answers: approve, reject, pay or delay ----------

const TOLD = {
  approve: () => ['was approved', 'Next, the office pays it.'],
  reject: (s) => ['was rejected', `Reason: ${s.reason}`],
  delay: (s) => ['will be paid later', `Expected on ${dayText(s.expectedOn)}. Reason: ${s.reason}`],
  pay: (s) => ['was paid', `Paid on ${dayText(s.paidOn)}. Reference: ${s.reference}`],
  'undo-pay': () => ['is not paid yet', 'It was marked as paid by mistake.'],
};

export async function move(auth, id, action, input) {
  await withTransaction(async (db) => {
    // The worker first, then the invoice: the same order as sending and withdrawing
    await db.query(
      `SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = (SELECT user_id FROM worker_invoices WHERE tenant_id = $1 AND id = $2) FOR UPDATE`, [auth.tenantId, id]);
    const { rows: [invoice] } = await db.query(
      `SELECT i.status, i.submitted_on AS "submittedOn", i.invoice_number AS n, i.user_id AS "userId", i.total, u.full_name AS "workerName"
         FROM worker_invoices i JOIN users u ON u.id = i.user_id WHERE i.tenant_id = $1 AND i.id = $2 FOR UPDATE OF i`, [auth.tenantId, id]);
    if (!invoice) throw errors.notFound('Invoice');
    const next = nextState(action, invoice, input);
    await db.query(
      `UPDATE worker_invoices SET status = $3, status_reason = $4, rejected_on = $5, expected_on = $6, paid_on = $7, payment_reference = $8 WHERE tenant_id = $1 AND id = $2`,
      [auth.tenantId, id, next.status, next.reason, next.rejectedOn, next.expectedOn, next.paidOn, next.reference]);
    if (next.status === 'rejected') await freeHours(db, auth, id);
    await addEvent(db, auth, id, { ...next, onDate: next.paidOn ?? next.expectedOn });
    const number = numberText(invoice.n);
    const [title, body] = TOLD[action](next);
    await notify(db, { tenantId: auth.tenantId, userIds: [invoice.userId], kind: 'pay', link: `/worker-invoices/${id}`, title: `${number} ${title}`, body: `${AUD.format(invoice.total)}. ${body}` });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Invoice ${number} of ${invoice.workerName} ${title}`,
      before: { status: invoice.status }, after: Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null)) });
  });
  return get(auth, id);
}

const hoursText = (minutes) => [minutes >= 60 && `${Math.floor(minutes / 60)} h`, minutes % 60 > 0 && `${minutes % 60} min`].filter(Boolean).join(' ');

export async function pdf(auth, id) {
  const i = await get(auth, id);
  const file = await invoicePdf({
    ...i,
    status: { paid: 'paid', withdrawn: 'cancelled', rejected: 'cancelled' }[i.status] ?? 'issued',
    cancelledOn: i.withdrawnOn ?? i.rejectedOn,
    seller: { name: i.sellerName, abn: i.sellerAbn, address: i.sellerAddress },
    jobName: [...new Set(i.lines.map((l) => l.projectName))].join(', '),
    issuedOn: i.submittedOn,
    notes: i.note,
    lines: i.lines.map((l) => ({ description: `${dayText(l.day)}, ${l.projectName}: ${hoursText(l.minutes)} at ${AUD.format(l.rate)} an hour`, amount: l.amount })),
  });
  // Every worker has an INV-0001, so the name goes into the file name too
  return { fileName: `${i.workerName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Worker'}-${i.number}.pdf`, file };
}
