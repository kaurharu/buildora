import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { notify } from '../../lib/notify.js';
import { gstRateFor } from '../../lib/gst.js';
import { nextPage } from '../../lib/paging.js';
import { withTransaction } from '../../db/pool.js';
import * as repo from './quotes.repository.js';
import { quoteNumberText } from './quoteNumber.js';
import { createProjectFromQuote } from './quoteProject.js';

export const STATUSES = ['draft', 'sent', 'accepted', 'declined'];

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'quote', ...entry });

// For the business: includes costs, markup and profit, which a client must never receive
function quoteView(r, lines) {
  return {
    id: r.id,
    number: quoteNumberText(r.quote_number),
    status: r.status,
    clientId: r.client_id,
    clientName: r.client_name,
    clientEmail: r.client_email,
    clientPhone: r.client_phone,
    title: r.title,
    street: r.street,
    suburb: r.suburb,
    state: r.state,
    postcode: r.postcode,
    startDate: r.start_date,
    targetEndDate: r.target_end_date,
    validUntil: r.valid_until,
    notes: r.notes,
    markupPct: r.markup_pct,
    gstRate: r.gst_rate,
    costTotal: r.cost_total,
    profit: r.profit,
    subtotal: r.subtotal, // without GST
    gst: r.gst,
    total: r.total,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    decidedAt: r.decided_at,
    declineReason: r.decline_reason,
    stageTemplateId: r.stage_template_id,
    stageTemplateName: r.stage_template_name,
    specTemplateId: r.spec_template_id,
    specTemplateName: r.spec_template_name,
    projectId: r.project_id,
    expired: r.status === 'sent' && r.valid_until < todayLocal(),
    ...(lines && {
      lines: lines.map((l) => ({
        description: l.description, costCodeId: l.cost_code_id, costCode: l.cost_code_id ? `${l.code} ${l.code_name}` : null,
        costAmount: l.cost_amount, price: l.price,
      })),
    }),
  };
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listQuotes(auth.tenantId, filters), filters.limit);
  return { items: rows.map((r) => quoteView(r)), hasMore };
}

export async function get(auth, id) {
  const quote = await repo.findQuote(auth.tenantId, id);
  if (!quote) throw errors.notFound('Quote');
  return quoteView(quote, await repo.findLines(auth.tenantId, id));
}

// What the form needs to show a live total on a new quote
export async function defaults(auth) {
  return { gstRate: gstRateFor(await repo.isGstRegistered(auth.tenantId)) };
}

// Everything chosen must belong to this business and be usable. What a draft already had may stay.
async function checkInput(db, auth, input, before = {}, beforeLines = []) {
  const fields = {};
  if (input.clientId !== before.client_id && !(await repo.isActiveClient(db, auth.tenantId, input.clientId))) fields.clientId = 'Choose a client from your list';
  if (input.validUntil !== before.valid_until && input.validUntil < todayLocal()) fields.validUntil = 'Choose today or a later date';
  if (input.stageTemplateId && !(await repo.hasStageTemplate(db, auth.tenantId, input.stageTemplateId))) fields.stageTemplateId = 'Choose a stage list from your list';
  if (input.specTemplateId && !(await repo.hasSpecTemplate(db, auth.tenantId, input.specTemplateId))) fields.specTemplateId = 'Choose a specification from your list';
  const kept = new Set(beforeLines.map((l) => l.cost_code_id));
  const usable = await repo.activeCodes(db, auth.tenantId, input.lines.map((l) => l.costCodeId).filter(Boolean));
  input.lines.forEach((l, i) => {
    if (l.costCodeId && !usable.has(l.costCodeId) && !kept.has(l.costCodeId)) fields[`lines.${i}.costCodeId`] = 'Choose a cost code from your list';
  });
  if (Object.keys(fields).length) throw errors.validation(fields);
}

const facts = (r) => ({ client: r.client_name, title: r.title, validUntil: r.valid_until, markupPct: r.markup_pct, lines: r.line_count, total: r.total });

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    await checkInput(db, auth, input);
    const number = await repo.nextNumber(db, auth.tenantId);
    const newId = await repo.insertQuote(db, auth, number, input);
    await repo.replaceLines(db, auth.tenantId, newId, input.lines);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Created quote ${quoteNumberText(number)}`, after: facts(await repo.findQuote(auth.tenantId, newId, db)) });
    return newId;
  });
  return get(auth, id);
}

async function lockDraft(db, auth, id) {
  const quote = await repo.lockQuote(db, auth.tenantId, id);
  if (!quote) throw errors.notFound('Quote');
  if (quote.status !== 'draft') throw businessRule('QUOTE_SENT', 'This quote has been sent, so it can no longer be changed.');
  return quote;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const before = await lockDraft(db, auth, id);
    await checkInput(db, auth, input, before, await repo.findLines(auth.tenantId, id, db));
    await repo.updateQuote(db, auth.tenantId, id, input);
    await repo.replaceLines(db, auth.tenantId, id, input.lines);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed quote ${quoteNumberText(before.quote_number)}`,
      before: facts(before), after: facts(await repo.findQuote(auth.tenantId, id, db)) });
  });
  return get(auth, id);
}

// The client sees it in the app from this moment
export async function send(auth, id) {
  const gstRate = gstRateFor(await repo.isGstRegistered(auth.tenantId));
  await withTransaction(async (db) => {
    const quote = await lockDraft(db, auth, id);
    if (quote.client_status !== 'active') throw businessRule('CLIENT_INACTIVE', 'This client can no longer sign in. Choose another client first.');
    if (quote.valid_until < todayLocal()) throw businessRule('QUOTE_EXPIRED', 'The "valid until" date has passed. Edit the quote and choose a later one.');
    await repo.markSent(db, auth.tenantId, id, gstRate);
    const number = quoteNumberText(quote.quote_number);
    const after = await repo.findQuote(auth.tenantId, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Sent quote ${number} to ${quote.client_name}`, before: { status: 'draft' }, after: { status: 'sent', total: after.total } });
    await notify(db, { tenantId: auth.tenantId, userIds: [quote.client_id], kind: 'quote', link: `/quotes/${id}`,
      title: `New quote from ${quote.business_name.slice(0, 120)}`, body: `${number} · ${quote.title}` });
  });
  return get(auth, id);
}

// To correct a sent quote, or offer a declined one again. The client stops seeing it until it is sent again.
export async function takeBack(auth, id) {
  await withTransaction(async (db) => {
    const quote = await repo.lockQuote(db, auth.tenantId, id);
    if (!quote) throw errors.notFound('Quote');
    if (quote.status === 'draft') return;
    if (quote.status === 'accepted') throw businessRule('QUOTE_ACCEPTED', 'The client has accepted this quote, so it can no longer be changed.');
    await repo.backToDraft(db, auth.tenantId, id);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Took back quote ${quoteNumberText(quote.quote_number)} to change it`,
      before: { status: quote.status, declineReason: quote.decline_reason }, after: { status: 'draft', declineReason: null } });
  });
  return get(auth, id);
}

// Accepting creates the project by itself. This is for quotes accepted before that existed, or when the project was deleted.
export async function createProject(auth, id) {
  await withTransaction(async (db) => {
    const quote = await repo.lockQuote(db, auth.tenantId, id);
    if (!quote) throw errors.notFound('Quote');
    if (quote.status !== 'accepted') throw businessRule('QUOTE_NOT_ACCEPTED', 'The client has not accepted this quote yet.');
    if (!quote.project_id) await createProjectFromQuote(db, quote, auth.userId);
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const quote = await lockDraft(db, auth, id);
    await repo.deleteQuote(db, auth.tenantId, id);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted draft quote ${quoteNumberText(quote.quote_number)}`, before: facts(quote) });
  });
}
