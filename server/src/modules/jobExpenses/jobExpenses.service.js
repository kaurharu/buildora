// Expenses of a subcontractor (H8, 5.18). Each is paid on its own, or as a line on the next progress claim, never both.
// The main contractor sees an expense only after it was sent, alone or on a claim.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { checkGst } from '../expenses/claims.service.js';
import { deleteReceipts, listReceipts, receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { NAMES } from '../payments/moves.js';
import { addEvent, applyMove, listEvents } from '../payments/payments.service.js';
import { findJob } from '../progressClaims/progressClaims.service.js';

export const STATUSES = Object.keys(NAMES);
const TYPE = 'job_expense';
const MAX_AGE_DAYS = 365;
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: TYPE, ...entry });

const SELECT = `
  SELECT e.id, e.tenant_id AS "mainId", e.sub_tenant_id AS "subId", e.work_package_id AS "jobId", e.spent_on AS "spentOn", e.description, e.amount, e.gst_amount AS "gstAmount",
         e.pay_with AS "payWith", e.payment_details AS "paymentDetails", e.status, e.progress_claim_id AS "claimId", 'PC-' || pc.claim_number AS "claimNumber",
         e.submitted_on AS "submittedOn", e.status_reason AS reason, e.rejected_on AS "rejectedOn", e.expected_on AS "expectedOn", e.paid_on AS "paidOn", e.payment_reference AS reference,
         s.business_name AS "subName", m.business_name AS "mainName", tc.name AS trade, p.name AS "projectName"
    FROM job_expenses e
    JOIN work_packages w ON w.id = e.work_package_id
    JOIN trade_categories tc ON tc.id = w.trade_category_id
    JOIN projects p ON p.id = w.project_id
    JOIN tenants s ON s.id = e.sub_tenant_id
    JOIN tenants m ON m.id = e.tenant_id
    LEFT JOIN progress_claims pc ON pc.id = e.progress_claim_id
   WHERE (e.sub_tenant_id = $1 OR (e.tenant_id = $1 AND e.status NOT IN ('draft', 'ready')))`;
const view = (auth, { mainId, subId, ...e }) => ({ ...e, mine: subId === auth.tenantId, overdue: e.status === 'delayed' && e.expectedOn < todayLocal() });

export async function forJob(auth, jobId) {
  const job = await findJob({ query }, auth, jobId);
  const { rows } = await query(`${SELECT} AND e.work_package_id = $2 ORDER BY e.created_at DESC, e.id LIMIT 200`, [auth.tenantId, jobId]);
  return { mine: job.subId === auth.tenantId, job: { id: job.id, trade: job.trade, projectName: job.projectName }, items: rows.map((r) => view(auth, r)) };
}

// The bank details of last time, on an expense or on a claim
export async function defaults(auth) {
  const { rows: [last] } = await query(
    `SELECT payment_details FROM (
       SELECT payment_details, created_at FROM job_expenses WHERE sub_tenant_id = $1 AND payment_details IS NOT NULL
       UNION ALL SELECT payment_details, created_at FROM progress_claims WHERE sub_tenant_id = $1
     ) x ORDER BY created_at DESC LIMIT 1`, [auth.tenantId]);
  return { paymentDetails: last?.payment_details ?? '' };
}

// For the office that pays: only the ones paid on their own. The others are on a progress claim.
export async function list(auth, { status, limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND e.tenant_id = $1 AND e.pay_with = 'separate' AND ($2::text IS NULL OR e.status = $2)
      ORDER BY array_position(ARRAY['submitted', 'delayed', 'approved'], e.status) NULLS LAST, e.submitted_on DESC, e.created_at DESC, e.id LIMIT $3 OFFSET $4`,
    [auth.tenantId, status, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map((r) => view(auth, r)), hasMore: page.hasMore };
}

export async function get(auth, id) {
  const { rows: [e] } = await query(`${SELECT} AND e.id = $2`, [auth.tenantId, id]);
  if (!e) throw errors.notFound('Expense');
  // The files belong to the subcontractor; the main contractor may open them through this expense
  const [receipts, events] = await Promise.all([receiptViews(e.subId, TYPE, id), listEvents({ query }, e.mainId, 'jobExpense', id)]);
  return { ...view(auth, e), receipts, events };
}

async function check(db, input) {
  const today = todayLocal();
  const fields = await checkGst(db, input);
  if (input.spentOn > today) fields.spentOn = 'This day has not come yet';
  if (input.spentOn < addDays(today, -MAX_AGE_DAYS)) fields.spentOn = 'Choose a day in the last year';
  if (Object.keys(fields).length) throw errors.validation(fields);
}
const values = (e) => [e.spentOn, e.description, e.amount, e.gstAmount, e.payWith, e.paymentDetails];
const facts = ({ paymentDetails, ...e }) => e; // bank details stay out of the activity log

export async function create(auth, jobId, input) {
  const id = await withTransaction(async (db) => {
    const job = await findJob(db, auth, jobId, 'FOR SHARE OF w');
    if (job.subId !== auth.tenantId) throw errors.notFound('Job');
    await check(db, input);
    const { rows: [e] } = await db.query(
      `INSERT INTO job_expenses (tenant_id, sub_tenant_id, work_package_id, created_by, spent_on, description, amount, gst_amount, pay_with, payment_details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`, [job.mainId, job.subId, job.id, auth.userId, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: e.id, summary: `Started an expense: ${input.description}`, after: facts(input) });
    return e.id;
  });
  return get(auth, id);
}

// Locks an expense of this subcontractor
async function lockMine(db, auth, id) {
  const { rows: [e] } = await db.query(
    `SELECT e.tenant_id AS "mainId", e.work_package_id AS "jobId", e.status, e.description, e.amount, e.pay_with AS "payWith", t.business_name AS "subName"
       FROM job_expenses e JOIN tenants t ON t.id = e.sub_tenant_id WHERE e.sub_tenant_id = $1 AND e.id = $2 FOR UPDATE OF e`, [auth.tenantId, id]);
  if (!e) throw errors.notFound('Expense');
  return e;
}
async function lockDraft(db, auth, id) {
  const e = await lockMine(db, auth, id);
  if (e.status !== 'draft') throw businessRule('EXPENSE_SENT', 'This expense was sent. Take it back to change it.');
  return e;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    await lockDraft(db, auth, id);
    await check(db, input);
    await db.query('UPDATE job_expenses SET spent_on = $2, description = $3, amount = $4, gst_amount = $5, pay_with = $6, payment_details = $7 WHERE id = $1', [id, ...values(input)]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed an expense: ${input.description}`, after: facts(input) });
  });
  return get(auth, id);
}

// Paid on its own: the main contractor gets it now. With a claim: it waits for the next one.
export async function send(auth, id) {
  await withTransaction(async (db) => {
    const e = await lockDraft(db, auth, id);
    if (!(await listReceipts(db, auth.tenantId, TYPE, id)).length) throw businessRule('RECEIPT_MISSING', 'Add a photo or PDF of the receipt first.');
    if (e.payWith === 'claim') {
      const { rowCount: open } = await db.query(
        `SELECT 1 FROM work_packages w WHERE w.id = $1 AND w.status IN ('accepted', 'working', 'complete') AND w.agreed_price >
           (SELECT coalesce(sum(c.work_amount), 0) FROM progress_claims c WHERE c.work_package_id = w.id AND c.status NOT IN ('rejected', 'withdrawn'))`, [e.jobId]);
      if (!open) throw businessRule('NO_MORE_CLAIMS', 'There is no progress claim left to send for this job. Choose to be paid separately.');
      await db.query(`UPDATE job_expenses SET status = 'ready' WHERE id = $1`, [id]);
      await audit(db, auth, { action: 'update', entityId: id, summary: `Put an expense on the next claim: ${e.description}` });
      return;
    }
    await db.query(`UPDATE job_expenses SET status = 'submitted', submitted_on = $2 WHERE id = $1`, [id, todayLocal()]);
    const main = { ...auth, tenantId: e.mainId };
    await addEvent(db, main, 'jobExpense', id, { status: 'submitted' });
    await notify(db, { tenantId: e.mainId, userIds: await officeIds(db, e.mainId, 'payments'), kind: 'expense', link: `/job-expenses/${id}`,
      title: `Expense from ${e.subName}`, body: `${AUD.format(e.amount)} · ${e.description.slice(0, 200)}` });
    for (const who of [auth, main]) await audit(db, who, { action: 'update', entityId: id, summary: `${e.subName} sent an expense: ${e.description}`, after: { status: 'submitted', amount: e.amount } });
  });
  return get(auth, id);
}

// Back to a draft: before there is an answer, or after a no
export async function takeBack(auth, id) {
  await withTransaction(async (db) => {
    const e = await lockMine(db, auth, id);
    if (e.status === 'included') throw businessRule('EXPENSE_ON_CLAIM', 'This expense is on a progress claim. Withdraw that claim first.');
    if (!['ready', 'submitted', 'rejected'].includes(e.status)) throw businessRule('STATUS_CHANGED', 'This expense can no longer be taken back. Refresh the page.');
    await db.query(`UPDATE job_expenses SET status = 'draft', submitted_on = NULL, status_reason = NULL, rejected_on = NULL WHERE id = $1`, [id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Took back an expense: ${e.description}`, before: { status: e.status }, after: { status: 'draft' } });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  const paths = await withTransaction(async (db) => {
    const e = await lockDraft(db, auth, id);
    const files = await deleteReceipts(db, auth.tenantId, TYPE, id);
    await db.query('DELETE FROM job_expenses WHERE id = $1', [id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted an expense: ${e.description}`, before: { amount: e.amount } });
    return files;
  });
  if (paths.length) await storage.remove(paths);
}

export const receipts = receiptsFor({ entityType: TYPE, lockDraft, get, audit });

// The main contractor answers, with the same steps as every other payment
export async function move(auth, id, action, input) {
  await withTransaction(async (db) => {
    const { rows: [e] } = await db.query(
      `SELECT e.id, e.status, e.submitted_on AS "submittedOn", e.amount AS total, e.description, e.sub_tenant_id AS "subId", t.business_name AS "subName"
         FROM job_expenses e JOIN tenants t ON t.id = e.sub_tenant_id
        WHERE e.tenant_id = $1 AND e.id = $2 AND e.pay_with = 'separate' AND e.status <> 'draft' FOR UPDATE OF e`, [auth.tenantId, id]);
    if (!e) throw errors.notFound('Expense');
    const what = e.description.slice(0, 80);
    await applyMove(db, auth, 'jobExpense', { ...e, name: `Your expense "${what}"`, fullName: `Expense "${what}" of ${e.subName}`,
      tell: { tenantId: e.subId, userIds: await officeIds(db, e.subId, 'jobs-for-others') } }, action, input);
  });
  return get(auth, id);
}
