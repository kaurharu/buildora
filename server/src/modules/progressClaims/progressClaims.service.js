// Progress claims (H4): the subcontractor asks for the part of the price that is done, the main contractor keeps the retention.
// Both businesses read the same claim; only the subcontractor makes and withdraws it.
import { query, withTransaction } from '../../db/pool.js';
import { isValidAbn } from '../../lib/abn.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { gstRateFor } from '../../lib/gst.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { invoicePdf } from '../invoices/invoicePdf.js';
import { NAMES } from '../payments/moves.js';
import { addEvent, applyMove, listEvents } from '../payments/payments.service.js';
import { cents, progressAmounts, retentionAmounts, text } from './amounts.js';

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
export const STATUSES = Object.keys(NAMES);
const OPEN = `c.status IN ('submitted', 'approved', 'delayed')`;
const numberText = (n) => `PC-${n}`;
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'progress_claim', ...entry });

// The job, for either of its two businesses. A subcontractor finds it only after it was accepted.
export async function findJob(db, auth, id, lock = '') {
  const { rows: [job] } = await db.query(
    `SELECT w.id, w.tenant_id AS "mainId", w.sub_tenant_id AS "subId", w.status, w.agreed_price AS price, w.retention_pct::float8 AS "retentionPct",
            tc.name AS trade, p.name AS "projectName"
       FROM work_packages w JOIN trade_categories tc ON tc.id = w.trade_category_id JOIN projects p ON p.id = w.project_id
      WHERE w.id = $2 AND w.accepted_at IS NOT NULL AND w.status IN ('accepted', 'working', 'complete', 'cancelled')
        AND (w.tenant_id = $1 OR w.sub_tenant_id = $1) ${lock}`,
    [auth.tenantId, id],
  );
  if (!job) throw errors.notFound('Job');
  return job;
}

// Rejected and withdrawn claims count for nothing, so their work can be claimed again
async function sums(db, jobId) {
  const { rows: [s] } = await db.query(
    `SELECT coalesce(sum(work_amount), 0.00) AS claimed, coalesce(sum(retention_amount), 0.00) AS held,
            coalesce(sum(subtotal - expenses_amount) FILTER (WHERE status IN ('approved', 'delayed', 'paid')), 0.00) AS approved,
            coalesce(sum(subtotal - expenses_amount) FILTER (WHERE status = 'paid'), 0.00) AS paid,
            count(*) FILTER (WHERE status = 'submitted')::int AS waiting
       FROM progress_claims WHERE work_package_id = $1 AND status NOT IN ('rejected', 'withdrawn')`,
    [jobId],
  );
  return s;
}

// Expenses that wait for the next claim (H8). A business registered for GST gets the GST of the receipt back from the
// tax office, so it asks for the price without it; the claim adds its own GST. Any other business asks for all it paid.
async function readyExpenses(db, jobId, lock = '') {
  const { rows } = await db.query(
    `SELECT e.id, e.description, CASE WHEN t.gst_registered THEN e.amount - e.gst_amount ELSE e.amount END AS amount
       FROM job_expenses e JOIN tenants t ON t.id = e.sub_tenant_id WHERE e.work_package_id = $1 AND e.status = 'ready' ORDER BY e.created_at, e.id ${lock}`, [jobId]);
  return rows;
}
const releaseExpenses = (db, claimId) => db.query(`UPDATE job_expenses SET status = 'ready', progress_claim_id = NULL WHERE progress_claim_id = $1`, [claimId]);

// Which claim can be sent next: 'progress', 'retention' or null, with the reason when there is none
function nextKind(job, s) {
  if (!['working', 'complete'].includes(job.status)) return { kind: null, why: job.status === 'accepted' ? 'Start the work first.' : 'This job was cancelled.' };
  if (s.waiting) return { kind: null, why: 'Your last claim is still waiting for an answer.' };
  if (cents(s.claimed) < cents(job.price)) return { kind: 'progress', why: null };
  if (cents(s.held) <= 0) return { kind: null, why: 'Everything has been claimed.' };
  return job.status === 'complete' ? { kind: 'retention', why: null } : { kind: null, why: 'Mark the job as complete to claim the retention.' };
}

const SELECT = `
  SELECT c.id, c.work_package_id AS "jobId", c.tenant_id AS "mainId", c.sub_tenant_id AS "subId", c.claim_number AS n, c.kind, c.percent_done::float8 AS "percentDone", c.status,
         c.work_amount AS "workAmount", c.retention_amount AS "retentionAmount", c.expense_lines AS "expenseLines", c.subtotal, c.gst_rate::float8 AS "gstRate", c.gst, c.total,
         c.submitted_on AS "submittedOn", c.due_on AS "dueOn", c.withdrawn_on AS "withdrawnOn", c.status_reason AS reason, c.rejected_on AS "rejectedOn",
         c.expected_on AS "expectedOn", c.paid_on AS "paidOn", c.payment_reference AS reference, c.payment_details AS "paymentDetails", c.note,
         c.seller_name AS "sellerName", c.seller_abn AS "sellerAbn", c.seller_address AS "sellerAddress", c.buyer_name AS "buyerName",
         tc.name AS trade, p.name AS "projectName"
    FROM progress_claims c
    JOIN work_packages w ON w.id = c.work_package_id
    JOIN trade_categories tc ON tc.id = w.trade_category_id
    JOIN projects p ON p.id = w.project_id
   WHERE (c.tenant_id = $1 OR c.sub_tenant_id = $1)`;

const view = (auth, { n, subId, mainId, ...c }) => ({
  ...c,
  number: numberText(n),
  mine: subId === auth.tenantId, // true for the subcontractor, who sent it
  title: c.gstRate > 0 ? 'Tax invoice' : 'Invoice',
  overdue: ['submitted', 'approved', 'delayed'].includes(c.status) && (c.expectedOn ?? c.dueOn) < todayLocal(),
});

// Everything about the money of one job, for both sides
export async function forJob(auth, jobId) {
  const job = await findJob({ query }, auth, jobId);
  const [s, { rows }] = await Promise.all([sums({ query }, jobId), query(`${SELECT} AND c.work_package_id = $2 ORDER BY c.claim_number DESC`, [auth.tenantId, jobId])]);
  const mine = job.subId === auth.tenantId;
  return {
    job: { id: job.id, trade: job.trade, projectName: job.projectName },
    summary: { price: job.price, retentionPct: job.retentionPct, claimed: s.claimed, held: s.held, approved: s.approved, paid: s.paid, left: text(cents(job.price) - cents(s.claimed)) },
    next: mine ? { ...nextKind(job, s), expenses: await readyExpenses({ query }, jobId) } : null,
    items: rows.map((r) => view(auth, r)),
  };
}

// What the form needs that is not about the job itself
export async function defaults(auth) {
  const [gstRate, { rows: [last] }, { rows: [me] }] = await Promise.all([
    gstRateFor(auth.tenantId),
    query('SELECT payment_details FROM progress_claims WHERE sub_tenant_id = $1 ORDER BY created_at DESC LIMIT 1', [auth.tenantId]),
    query('SELECT abn FROM tenants WHERE id = $1', [auth.tenantId]),
  ]);
  return { gstRate, hasAbn: isValidAbn(me.abn), paymentDetails: last?.payment_details ?? '', dueOn: addDays(todayLocal(), 14) };
}

export async function submit(auth, input) {
  const today = todayLocal();
  if (input.dueOn < today) throw errors.validation({ dueOn: 'Choose today or a later date' });
  const id = await withTransaction(async (db) => {
    const job = await findJob(db, auth, input.jobId, 'FOR UPDATE OF w');
    if (job.subId !== auth.tenantId) throw errors.notFound('Job'); // the main contractor cannot claim from itself
    const { rows: [seller] } = await db.query('SELECT business_name AS name, abn, business_address AS address FROM tenants WHERE id = $1', [job.subId]);
    const { rows: [buyer] } = await db.query('SELECT business_name AS name, abn FROM tenants WHERE id = $1', [job.mainId]);
    if (!isValidAbn(seller.abn)) throw businessRule('ABN_MISSING', 'A claim needs your ABN. The owner adds it in My profile, Business.');
    const s = await sums(db, job.id);
    const { kind, why } = nextKind(job, s);
    if (kind !== input.kind) throw businessRule('CLAIM_NOT_POSSIBLE', why ?? 'This job changed in the meantime. Open it again.');

    const base = { claimed: cents(s.claimed), held: cents(s.held), gstRate: await gstRateFor(auth.tenantId) };
    const expenses = kind === 'progress' ? await readyExpenses(db, job.id, 'FOR UPDATE OF e') : [];
    const percent = kind === 'retention' ? 100 : input.percentDone;
    const a = kind === 'retention' ? retentionAmounts(base) : progressAmounts({ ...base, price: cents(job.price), retentionPct: job.retentionPct, percent, expenses: expenses.reduce((sum, e) => sum + cents(e.amount), 0) });
    if (kind === 'progress' && a.work <= 0) throw errors.validation({ percentDone: `You already claimed ${AUD.format(s.claimed)}. Enter a higher percentage.` });
    if (text(a.total) !== input.total) throw conflict('CLAIM_CHANGED', 'The amounts changed while you were looking. Open the claim again.');

    const { rows: [claim] } = await db.query(
      `INSERT INTO progress_claims (tenant_id, sub_tenant_id, work_package_id, claim_number, kind, percent_done, work_amount, retention_amount, subtotal, gst_rate, gst, total,
                                    submitted_by, submitted_on, due_on, payment_details, note, seller_name, seller_abn, seller_address, buyer_name, buyer_abn,
                                    expenses_amount, expense_lines)
       SELECT $1, $2, $3, coalesce(max(claim_number), 0) + 1, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23
         FROM progress_claims WHERE work_package_id = $3
       RETURNING id, claim_number AS n`,
      [job.mainId, job.subId, job.id, kind, percent, text(a.work), text(a.retention), text(a.subtotal), base.gstRate, text(a.gst), text(a.total),
        auth.userId, today, input.dueOn, input.paymentDetails, input.note, seller.name, seller.abn, seller.address, buyer.name, buyer.abn, text(a.expenses), JSON.stringify(expenses)],
    );
    await db.query(`UPDATE job_expenses SET status = 'included', progress_claim_id = $1 WHERE id = ANY($2)`, [claim.id, expenses.map((e) => e.id)]);
    await tell(db, auth, { ...job, sellerName: seller.name, buyerName: buyer.name }, { ...claim, total: text(a.total) }, {
      status: 'submitted', did: 'sent', body: `${AUD.format(text(a.total))} for ${job.trade}, ${job.projectName}. Pay by ${dayText(input.dueOn)}.`,
    });
    return claim.id;
  });
  return get(auth, id);
}

// The event for the story, the news for the main contractor, and a line in both activity logs
async function tell(db, auth, job, claim, { status, did, body }) {
  const main = { ...auth, tenantId: job.mainId };
  const number = numberText(claim.n);
  await addEvent(db, main, 'progress', claim.id, { status });
  await notify(db, { tenantId: job.mainId, userIds: await officeIds(db, job.mainId, 'payments'), kind: 'progress_claim', link: `/progress-claims/${claim.id}`, title: `${job.sellerName} ${did} claim ${number}`, body });
  const entry = { action: status === 'submitted' ? 'create' : 'update', entityId: claim.id, after: { status, total: claim.total } };
  await audit(db, main, { ...entry, summary: `${job.sellerName} ${did} claim ${number} for ${job.trade} on ${job.projectName}` });
  await audit(db, auth, { ...entry, summary: `${did === 'sent' ? 'Sent' : 'Withdrew'} claim ${number} for ${job.trade} on ${job.projectName} to ${job.buyerName}` });
}

export async function get(auth, id) {
  const { rows: [claim] } = await query(`${SELECT} AND c.id = $2`, [auth.tenantId, id]);
  if (!claim) throw errors.notFound('Claim');
  // The main contractor is warned before it gives the retention back (H7)
  const { rows: [{ openDefects }] } = await query(
    `SELECT count(*)::int AS "openDefects" FROM defects WHERE tenant_id = $1 AND work_package_id = $2 AND status <> 'closed'`, [auth.tenantId, claim.jobId]);
  return { ...view(auth, claim), openDefects, events: await listEvents({ query }, claim.mainId, 'progress', id) };
}

// A mistake: the claim keeps its number, and the work can be claimed again
export async function withdraw(auth, id) {
  await withTransaction(async (db) => {
    const { rows: [found] } = await db.query('SELECT work_package_id AS "jobId" FROM progress_claims WHERE id = $1 AND sub_tenant_id = $2', [id, auth.tenantId]);
    if (!found) throw errors.notFound('Claim');
    // The job first, then the claim: the same order as sending one
    const job = await findJob(db, auth, found.jobId, 'FOR UPDATE OF w');
    const { rows: [claim] } = await db.query(
      'SELECT id, claim_number AS n, status, total, seller_name AS "sellerName", buyer_name AS "buyerName" FROM progress_claims WHERE id = $1 FOR UPDATE', [id]);
    if (claim.status !== 'submitted') throw businessRule('CLAIM_ANSWERED', 'This claim was already answered, so it can no longer be withdrawn. Refresh the page.');
    await db.query(`UPDATE progress_claims SET status = 'withdrawn', withdrawn_on = $2 WHERE id = $1`, [id, todayLocal()]);
    await releaseExpenses(db, id);
    await tell(db, auth, { ...job, sellerName: claim.sellerName, buyerName: claim.buyerName }, claim, { status: 'withdrawn', did: 'withdrew', body: 'You do not need to pay it.' });
  });
  return get(auth, id);
}

// ---------- The main contractor answers: approve, reject, pay or delay ----------

// All claims this business has to pay, the most urgent first
export async function list(auth, { status, limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND c.tenant_id = $1 AND ($2::text IS NULL OR c.status = $2)
      ORDER BY ${OPEN} DESC, CASE WHEN ${OPEN} THEN coalesce(c.expected_on, c.due_on) END, c.submitted_on DESC, c.created_at DESC, c.id LIMIT $3 OFFSET $4`,
    [auth.tenantId, status, limit + 1, offset],
  );
  const page = nextPage(rows, limit);
  return { items: page.rows.map((r) => view(auth, r)), hasMore: page.hasMore };
}

export async function move(auth, id, action, input) {
  await withTransaction(async (db) => {
    const { rows: [found] } = await db.query('SELECT work_package_id AS "jobId" FROM progress_claims WHERE id = $1 AND tenant_id = $2', [id, auth.tenantId]);
    if (!found) throw errors.notFound('Claim');
    // The job first, then the claim: the same order as sending and withdrawing
    const job = await findJob(db, auth, found.jobId, 'FOR UPDATE OF w');
    const { rows: [claim] } = await db.query(
      'SELECT id, claim_number AS n, status, submitted_on AS "submittedOn", total, seller_name AS "sellerName", buyer_name AS "buyerName" FROM progress_claims WHERE id = $1 FOR UPDATE', [id]);
    if (action === 'reject') {
      // Later claims start where this one ended, so it can only be taken out while it is the newest
      const { rowCount: later } = await db.query(
        `SELECT 1 FROM progress_claims WHERE work_package_id = $1 AND claim_number > $2 AND status NOT IN ('rejected', 'withdrawn') LIMIT 1`, [job.id, claim.n]);
      if (later) throw businessRule('LATER_CLAIM', 'There is a newer claim that builds on this one. Reject the newest claim first.');
    }
    const number = numberText(claim.n);
    const next = await applyMove(db, auth, 'progress', {
      ...claim, name: `Your claim ${number}`, fullName: `Claim ${number} of ${claim.sellerName} for ${job.trade} on ${job.projectName}`,
      tell: { tenantId: job.subId, userIds: await officeIds(db, job.subId, 'jobs-for-others') },
    }, action, input);
    if (next.status === 'rejected') await releaseExpenses(db, id);
    await audit(db, { ...auth, tenantId: job.subId }, { action: 'update', entityId: id, before: { status: claim.status }, after: { status: next.status },
      summary: `${claim.buyerName} marked claim ${number} for ${job.trade} on ${job.projectName} as ${NAMES[next.status]}` });
  });
  return get(auth, id);
}

export async function pdf(auth, id) {
  const c = await get(auth, id);
  const job = `${c.trade}, ${c.projectName}`;
  const lines = c.kind === 'retention'
    ? [{ description: `${job}: retention paid out`, amount: c.subtotal }]
    : [{ description: `${job}: work done up to ${c.percentDone}% of the job`, amount: c.workAmount }, { description: 'Retention kept back', amount: text(-cents(c.retentionAmount)) },
      ...c.expenseLines.map((e) => ({ description: `Expense: ${e.description}`, amount: e.amount }))];
  const file = await invoicePdf({
    ...c,
    status: { paid: 'paid', withdrawn: 'cancelled', rejected: 'cancelled' }[c.status] ?? 'issued',
    cancelledOn: c.withdrawnOn ?? c.rejectedOn,
    seller: { name: c.sellerName, abn: c.sellerAbn, address: c.sellerAddress },
    jobName: c.projectName, issuedOn: c.submittedOn, notes: c.note, lines: lines.filter((l) => cents(l.amount) !== 0),
  });
  return { fileName: `${c.sellerName.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Claim'}-${c.number}.pdf`, file };
}
