// Expense claims (3.23, F11): a worker paid for something on a project and wants the money back.
// A claim starts as a draft that only the worker sees. It can be sent once it has a receipt.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { NAMES } from '../payments/moves.js';
import { addEvent, applyMove, listEvents } from '../payments/payments.service.js';

export const STATUSES = ['draft', ...Object.keys(NAMES)];
const MAX_AGE_DAYS = 365;
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const isWorker = (auth) => ['employee', 'supervisor'].includes(auth.role);
export const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'expense_claim', ...entry });

const MY_PROJECTS = `
  FROM projects p JOIN project_assignments pa ON pa.project_id = p.id AND pa.user_id = $2 AND pa.status = 'active'
 WHERE p.tenant_id = $1 AND p.status <> 'closed'`;

// What the form needs
export async function options(auth) {
  const [{ rows: projects }, { rows: categories }, { rows: [last] }] = await Promise.all([
    query(`SELECT DISTINCT p.id, p.name ${MY_PROJECTS} ORDER BY p.name, p.id`, [auth.tenantId, auth.userId]),
    query(`SELECT id, name FROM expense_categories WHERE tenant_id = $1 AND status = 'active' ORDER BY lower(name)`, [auth.tenantId]),
    query('SELECT payment_details FROM expense_claims WHERE tenant_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1', [auth.tenantId, auth.userId]),
  ]);
  return { projects, categories, paymentDetails: last?.payment_details ?? '' };
}

// A worker sees all of their own; the office sees what was sent
const SELECT = `
  SELECT c.id, c.user_id AS "userId", u.full_name AS "workerName", c.project_id AS "projectId", p.name AS "projectName", c.category_id AS "categoryId", k.name AS category,
         c.spent_on AS "spentOn", c.description, c.amount, c.gst_amount AS "gstAmount", c.payment_details AS "paymentDetails", c.status, c.submitted_on AS "submittedOn",
         c.cost_code_id AS "costCodeId", c.status_reason AS reason, c.rejected_on AS "rejectedOn", c.expected_on AS "expectedOn", c.paid_on AS "paidOn", c.payment_reference AS reference
    FROM expense_claims c
    JOIN users u ON u.id = c.user_id
    JOIN projects p ON p.id = c.project_id
    JOIN expense_categories k ON k.id = c.category_id
   WHERE c.tenant_id = $1 AND CASE WHEN $2::uuid IS NULL THEN c.status <> 'draft' ELSE c.user_id = $2 END`;
const scope = (auth) => [auth.tenantId, isWorker(auth) ? auth.userId : null];
const view = (c) => ({ ...c, overdue: c.status === 'delayed' && c.expectedOn < todayLocal() });

export async function list(auth, { status, limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND ($3::text IS NULL OR c.status = $3) ORDER BY array_position(ARRAY['draft', 'submitted', 'delayed', 'approved'], c.status) NULLS LAST, c.submitted_on DESC, c.created_at DESC, c.id LIMIT $4 OFFSET $5`,
    [...scope(auth), status, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map(view), hasMore: page.hasMore };
}

export async function listReceipts(db, tenantId, claimId) {
  const { rows } = await db.query(
    `SELECT id, storage_path AS path, original_name AS name, mime_type AS type FROM files
      WHERE tenant_id = $1 AND entity_type = 'expense_claim' AND entity_id = $2 AND status = 'ready' AND deleted_at IS NULL ORDER BY created_at, id`, [tenantId, claimId]);
  return rows;
}

export async function get(auth, id) {
  const { rows: [claim] } = await query(`${SELECT} AND c.id = $3`, [...scope(auth), id]);
  if (!claim) throw errors.notFound('Claim');
  const receipts = await listReceipts({ query }, auth.tenantId, id);
  const urls = await storage.signedUrls(receipts.map((r) => r.path));
  const events = await listEvents({ query }, auth.tenantId, 'claim', id);
  return { ...view(claim), events, receipts: receipts.map((r) => ({ id: r.id, name: r.name, isPdf: r.type === 'application/pdf', url: urls.get(r.path) ?? null })) };
}

async function checkInput(db, auth, input, before = {}) {
  const today = todayLocal();
  const fields = {};
  const { rowCount: myProject } = await db.query(`SELECT 1 ${MY_PROJECTS} AND p.id = $3 LIMIT 1`, [auth.tenantId, auth.userId, input.projectId]);
  if (!myProject && input.projectId !== before.projectId) fields.projectId = 'Choose one of your projects';
  const { rowCount: category } = await db.query(`SELECT 1 FROM expense_categories WHERE tenant_id = $1 AND id = $2 AND status = 'active'`, [auth.tenantId, input.categoryId]);
  if (!category && input.categoryId !== before.categoryId) fields.categoryId = 'Choose a category from the list';
  if (input.spentOn > today) fields.spentOn = 'This day has not come yet';
  if (input.spentOn < addDays(today, -MAX_AGE_DAYS)) fields.spentOn = 'Choose a day in the last year';
  // GST is 1/11 of a price that has 10% GST in it, so it can never be more (one cent for rounding)
  const { rows: [{ highest }] } = await db.query(
    `SELECT round($1::numeric * r.rate / (100 + r.rate), 2) + 0.01 AS highest FROM (SELECT tax_setting('gst_rate', $2::date) AS rate) r`, [input.amount, input.spentOn]);
  if (Number(input.gstAmount) > Number(highest)) fields.gstAmount = `The GST in ${AUD.format(input.amount)} is at most ${AUD.format(Number(highest) - 0.01)}`;
  if (Object.keys(fields).length) throw errors.validation(fields);
}

const values = (c) => [c.projectId, c.categoryId, c.spentOn, c.description, c.amount, c.gstAmount, c.paymentDetails];
const facts = ({ paymentDetails, ...c }) => c; // bank details stay out of the activity log

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    await checkInput(db, auth, input);
    const { rows: [claim] } = await db.query(
      `INSERT INTO expense_claims (tenant_id, user_id, project_id, category_id, spent_on, description, amount, gst_amount, payment_details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, [auth.tenantId, auth.userId, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: claim.id, summary: `Started an expense claim: ${input.description}`, after: facts(input) });
    return claim.id;
  });
  return get(auth, id);
}

// Locks a claim of this worker. A claim that is not theirs is simply not found.
export async function lockMine(db, auth, id) {
  const { rows: [claim] } = await db.query(
    `SELECT status, project_id AS "projectId", category_id AS "categoryId", spent_on AS "spentOn", description, amount, gst_amount AS "gstAmount"
       FROM expense_claims WHERE tenant_id = $1 AND user_id = $2 AND id = $3 FOR UPDATE`, [auth.tenantId, auth.userId, id]);
  if (!claim) throw errors.notFound('Claim');
  return claim;
}
export async function lockDraft(db, auth, id) {
  const claim = await lockMine(db, auth, id);
  if (claim.status !== 'draft') throw businessRule('CLAIM_SENT', 'This claim was sent to the office. Take it back to change it.');
  return claim;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const { status, ...before } = await lockDraft(db, auth, id);
    await checkInput(db, auth, input, before);
    await db.query(
      `UPDATE expense_claims SET project_id = $3, category_id = $4, spent_on = $5, description = $6, amount = $7, gst_amount = $8, payment_details = $9 WHERE tenant_id = $1 AND id = $2`,
      [auth.tenantId, id, ...values(input)]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed an expense claim: ${input.description}`, before, after: facts(input) });
  });
  return get(auth, id);
}

export async function submit(auth, id) {
  await withTransaction(async (db) => {
    const claim = await lockDraft(db, auth, id);
    if (!(await listReceipts(db, auth.tenantId, id)).length) throw businessRule('RECEIPT_MISSING', 'Add a photo or PDF of the receipt first.');
    await db.query(`UPDATE expense_claims SET status = 'submitted', submitted_on = $3,
              cost_code_id = (SELECT cost_code_id FROM expense_categories WHERE id = expense_claims.category_id)
        WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id, todayLocal()]);
    await addEvent(db, auth, 'claim', id, { status: 'submitted' });
    const { rows: [me] } = await db.query('SELECT full_name AS name FROM users WHERE id = $1', [auth.userId]);
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId), kind: 'expense', link: `/expense-claims/${id}`,
      title: `Expense claim from ${me.name}`, body: `${AUD.format(claim.amount)} · ${claim.description.slice(0, 200)}` });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Sent an expense claim: ${claim.description}`, before: { status: 'draft' }, after: { status: 'submitted', amount: claim.amount } });
  });
  return get(auth, id);
}

// Back to a draft: before the office answers, or after it said no, to fix it and send it again
export async function takeBack(auth, id) {
  await withTransaction(async (db) => {
    const claim = await lockMine(db, auth, id);
    if (!['submitted', 'rejected'].includes(claim.status)) throw businessRule('STATUS_CHANGED', 'This claim can no longer be taken back. Refresh the page.');
    await db.query(`UPDATE expense_claims SET status = 'draft', submitted_on = NULL, status_reason = NULL, rejected_on = NULL WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Took back an expense claim: ${claim.description}`, before: { status: claim.status }, after: { status: 'draft' } });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  const paths = await withTransaction(async (db) => {
    const { status, ...claim } = await lockDraft(db, auth, id);
    const { rows: files } = await db.query(
      `DELETE FROM files WHERE tenant_id = $1 AND entity_type = 'expense_claim' AND entity_id = $2 RETURNING storage_path AS path`, [auth.tenantId, id]);
    await db.query('DELETE FROM expense_claims WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted an expense claim: ${claim.description}`, before: claim });
    return files.map((f) => f.path);
  });
  if (paths.length) await storage.remove(paths);
}

// ---------- The office answers (F12) ----------

async function lockSent(db, auth, id) {
  const { rows: [claim] } = await db.query(
    `SELECT c.id, c.status, c.submitted_on AS "submittedOn", c.user_id AS "userId", c.amount AS total, c.description, c.cost_code_id AS "costCodeId", c.payslip_id AS "payslipId", u.full_name AS "workerName"
       FROM expense_claims c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = $1 AND c.id = $2 AND c.status <> 'draft' FOR UPDATE OF c`, [auth.tenantId, id]);
  if (!claim) throw errors.notFound('Claim');
  return claim;
}

export async function move(auth, id, action, input) {
  await withTransaction(async (db) => {
    const claim = await lockSent(db, auth, id);
    if (claim.payslipId) throw businessRule('PAID_IN_PAY_RUN', 'This claim was paid in a pay run. Reopen that pay run to change it.');
    const what = claim.description.slice(0, 80);
    await applyMove(db, auth, 'claim', { ...claim, name: `Your claim "${what}"`, fullName: `Claim "${what}" of ${claim.workerName}` }, action, input);
  });
  return get(auth, id);
}

// Where the money lands in the project's budget. It never changes what is paid, so it can be corrected at any time.
export async function setCostCode(auth, id, { costCodeId }) {
  await withTransaction(async (db) => {
    const claim = await lockSent(db, auth, id);
    const { rows: [code] } = await db.query('SELECT code, name FROM cost_codes WHERE tenant_id = $1 AND id = $2', [auth.tenantId, costCodeId]);
    if (!code) throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
    await db.query('UPDATE expense_claims SET cost_code_id = $3 WHERE tenant_id = $1 AND id = $2', [auth.tenantId, id, costCodeId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Put the claim "${claim.description.slice(0, 80)}" on cost code ${code.code} ${code.name}`,
      before: { costCodeId: claim.costCodeId }, after: { costCodeId } });
  });
  return get(auth, id);
}
