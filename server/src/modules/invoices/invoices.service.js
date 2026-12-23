// Invoices to clients (6.13, K1): write a draft, issue it with a number, and give the client a PDF.
// The contents follow the ATO's list for tax invoices of $1,000 or more: the words "Tax invoice", the seller's name and ABN,
// the issue date, each item with its price, the GST amount, which items are taxable (here: all) and the buyer's name.
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { isValidAbn } from '../../lib/abn.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { gstRateFor } from '../../lib/gst.js';
import { notify } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { get as getBudget } from '../budgets/budgets.service.js';
import { findProject } from '../projects/projects.repository.js';
import { invoicePdf } from './invoicePdf.js';
import * as repo from './invoices.repository.js';

export const STATUSES = ['draft', 'issued', 'paid', 'cancelled'];
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
export const invoiceNumberText = (n) => (n ? `INV-${String(n).padStart(4, '0')}` : null);

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'invoice', ...entry });

function view(r, lines) {
  return {
    id: r.id,
    number: invoiceNumberText(r.invoice_number),
    // A business that is not registered for GST must not call it a tax invoice
    title: r.gst_rate > 0 ? 'Tax invoice' : 'Invoice',
    status: r.status,
    projectId: r.project_id,
    clientId: r.client_id,
    clientEmail: r.client_email,
    clientPhone: r.client_phone,
    seller: { name: r.seller_name, abn: r.seller_abn?.trim() ?? null, address: r.seller_address },
    buyerName: r.buyer_name,
    jobName: r.job_name,
    jobAddress: r.job_address || null,
    issuedOn: r.issued_on,
    dueOn: r.due_on,
    overdue: r.status === 'issued' && r.due_on < todayLocal(),
    paidOn: r.paid_on,
    cancelledOn: r.cancelled_on,
    cancelReason: r.cancel_reason,
    notes: r.notes,
    paymentDetails: r.payment_details,
    gstRate: r.gst_rate,
    subtotal: r.subtotal, // without GST
    gst: r.gst,
    total: r.total,
    ...(lines && { lines }),
  };
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listInvoices(auth, filters), filters.limit);
  return { items: rows.map((r) => view(r)), hasMore };
}

export async function get(auth, id) {
  const invoice = await repo.findInvoice(auth, id);
  if (!invoice) throw errors.notFound('Invoice');
  return view(invoice, await repo.findLines(auth.tenantId, id));
}

// What the form needs once a project is chosen: who can be billed, and how much of the contract is billed already
export async function defaults(auth, projectId) {
  const { budget } = await getBudget(auth, projectId); // refuses a project of another business
  return {
    gstRate: await gstRateFor(auth.tenantId),
    clients: await repo.projectClients({ query }, auth.tenantId, projectId),
    contractPrice: budget?.revisedContractPrice ?? null,
    invoiced: await repo.invoicedAmount(auth.tenantId, projectId),
    paymentDetails: await repo.lastPaymentDetails(auth.tenantId),
  };
}

async function checkInput(db, auth, input, before = {}) {
  const fields = {};
  const project = await findProject(auth, input.projectId);
  if (!project) fields.projectId = 'Choose a project from your list';
  else if (!(await repo.projectClients(db, auth.tenantId, input.projectId)).some((c) => c.id === input.clientId)) fields.clientId = 'Choose a client of this project';
  if (input.dueOn !== before.due_on && input.dueOn < todayLocal()) fields.dueOn = 'Choose today or a later date';
  if (Object.keys(fields).length) throw errors.validation(fields);
}

const facts = (r) => ({ client: r.buyer_name, project: r.job_name, dueOn: r.due_on, lines: r.line_count, total: r.total });

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    await checkInput(db, auth, input);
    const newId = await repo.insertInvoice(db, auth, input);
    await repo.replaceLines(db, auth.tenantId, newId, input.lines);
    const after = await repo.findInvoice(auth, newId, db);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Created a draft invoice for ${after.buyer_name}`, after: facts(after) });
    return newId;
  });
  return get(auth, id);
}

async function lockDraft(db, auth, id) {
  const invoice = await repo.lockInvoice(db, auth, id);
  if (!invoice) throw errors.notFound('Invoice');
  if (invoice.status !== 'draft') throw businessRule('INVOICE_ISSUED', 'This invoice has been issued, so it can no longer be changed.');
  return invoice;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const before = await lockDraft(db, auth, id);
    await checkInput(db, auth, input, before);
    await repo.updateInvoice(db, auth.tenantId, id, input);
    await repo.replaceLines(db, auth.tenantId, id, input.lines);
    const after = await repo.findInvoice(auth, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed a draft invoice for ${after.buyer_name}`, before: facts(before), after: facts(after) });
  });
  return get(auth, id);
}

// From this moment the invoice has a number, never changes, and the client can see it
export async function issue(auth, id) {
  await withTransaction(async (db) => {
    const draft = await lockDraft(db, auth, id);
    if (!isValidAbn(draft.seller_abn)) throw businessRule('ABN_MISSING', 'An invoice needs your ABN. The owner can add it in My profile, Business.');
    if (draft.client_status !== 'active') throw businessRule('CLIENT_INACTIVE', 'This client can no longer sign in. Choose another client first.');
    const today = todayLocal();
    if (draft.due_on < today) throw businessRule('DUE_DATE_PASSED', 'The due date has passed. Edit the invoice and choose a later one.');
    const next = await repo.nextNumber(db, auth.tenantId);
    await repo.markIssued(db, draft, next, today);
    const number = invoiceNumberText(next);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Issued invoice ${number} to ${draft.buyer_name}`, before: { status: 'draft' }, after: { status: 'issued', total: draft.total } });
    await notify(db, { tenantId: auth.tenantId, userIds: [draft.client_id], forClient: true, kind: 'invoice', link: `/invoices/${id}`,
      title: `New invoice from ${draft.seller_name.slice(0, 120)}`, body: `${number} · ${draft.job_name} · ${AUD.format(draft.total)}` });
  });
  return get(auth, id);
}

async function lockIssued(db, auth, id, status) {
  const invoice = await repo.lockInvoice(db, auth, id);
  if (!invoice) throw errors.notFound('Invoice');
  if (invoice.status !== status) throw businessRule('INVOICE_CHANGED', `This invoice is ${invoice.status} now. Refresh the page.`);
  return invoice;
}

// Always the full amount: Buildora does not track part payments
export async function markPaid(auth, id, { paidOn }) {
  await withTransaction(async (db) => {
    const invoice = await lockIssued(db, auth, id, 'issued');
    if (paidOn > todayLocal()) throw errors.validation({ paidOn: 'Choose today or an earlier date' });
    if (paidOn < invoice.issued_on) throw errors.validation({ paidOn: 'This is before the invoice was issued' });
    await repo.setState(db, auth.tenantId, id, { status: 'paid', paidOn });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Marked invoice ${invoiceNumberText(invoice.invoice_number)} as paid`,
      before: { status: 'issued', paidOn: null }, after: { status: 'paid', paidOn } });
  });
  return get(auth, id);
}

export async function undoPaid(auth, id) {
  await withTransaction(async (db) => {
    const invoice = await lockIssued(db, auth, id, 'paid');
    await repo.setState(db, auth.tenantId, id, { status: 'issued' });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Marked invoice ${invoiceNumberText(invoice.invoice_number)} as not paid`,
      before: { status: 'paid', paidOn: invoice.paid_on }, after: { status: 'issued', paidOn: null } });
  });
  return get(auth, id);
}

// A wrong invoice is cancelled, not deleted: it keeps its number, and the client can see why
export async function cancel(auth, id, { reason }) {
  await withTransaction(async (db) => {
    const invoice = await lockIssued(db, auth, id, 'issued');
    await repo.setState(db, auth.tenantId, id, { status: 'cancelled', cancelledOn: todayLocal(), cancelReason: reason });
    const number = invoiceNumberText(invoice.invoice_number);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Cancelled invoice ${number}`, before: { status: 'issued', reason: null }, after: { status: 'cancelled', reason } });
    await notify(db, { tenantId: auth.tenantId, userIds: [invoice.client_id], forClient: true, kind: 'invoice', link: `/invoices/${id}`,
      title: `${number} was cancelled`, body: `You do not need to pay it. Reason: ${reason.slice(0, 200)}` });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const invoice = await lockDraft(db, auth, id);
    await repo.deleteInvoice(db, auth.tenantId, id);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted a draft invoice for ${invoice.buyer_name}`, before: facts(invoice) });
  });
}

export async function pdf(auth, id) {
  const invoice = await get(auth, id);
  return { fileName: `${invoice.number || 'Draft-invoice'}.pdf`, file: await invoicePdf(invoice) };
}
