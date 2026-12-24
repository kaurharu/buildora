// The client's side of a quote (B2, B3): read it, then accept or decline it
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { notify, officeIds } from '../../lib/notify.js';
import { withTransaction } from '../../db/pool.js';
import * as repo from './quotes.repository.js';
import { quoteNumberText } from './quoteNumber.js';
import { settleQuote } from './quoteProject.js';

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

// Built field by field on purpose: costs, markup, profit and cost codes must never reach a client
function clientView(r, lines) {
  return {
    id: r.id,
    number: quoteNumberText(r.quote_number),
    status: r.status,
    title: r.title,
    street: r.street,
    suburb: r.suburb,
    state: r.state,
    postcode: r.postcode,
    startDate: r.start_date,
    targetEndDate: r.target_end_date,
    validUntil: r.valid_until,
    expired: r.status === 'sent' && r.valid_until < todayLocal(),
    notes: r.notes,
    gstRate: r.gst_rate,
    subtotal: r.subtotal,
    gst: r.gst,
    total: r.total,
    sentAt: r.sent_at,
    decidedAt: r.decided_at,
    declineReason: r.decline_reason,
    projectId: r.project_id,
    forProjectName: r.for_project_name,
    ...(lines && {
      from: { businessName: r.business_name, abn: r.business_abn, address: r.business_address },
      lines: lines.map((l) => ({ description: l.description, price: l.price })),
    }),
  };
}

// A draft, or a quote for someone else, does not exist for this client
const isTheirs = (auth, quote) => quote && quote.client_id === auth.userId && quote.status !== 'draft';

export async function list(auth) {
  return { items: (await repo.listForClient(auth.tenantId, auth.userId)).map((r) => clientView(r)) };
}

export async function get(auth, id) {
  const quote = await repo.findQuote(auth.tenantId, id);
  if (!isTheirs(auth, quote)) throw errors.notFound('Quote');
  return clientView(quote, await repo.findLines(auth.tenantId, id));
}

// sentAt says which version the client was looking at. If the builder changed the quote and sent it again
// meanwhile, the answer is refused, so nobody ever accepts a price they have not seen.
export async function decide(auth, id, { status, sentAt, reason = null }) {
  await withTransaction(async (db) => {
    const quote = await repo.lockQuote(db, auth.tenantId, id);
    if (!isTheirs(auth, quote)) throw errors.notFound('Quote');
    if (quote.sent_at.getTime() !== new Date(sentAt).getTime()) throw conflict('QUOTE_CHANGED', 'This quote was changed after you opened it. Please read it again.');
    if (quote.status === status) return; // a double tap
    if (quote.status !== 'sent') throw businessRule('QUOTE_DECIDED', `This quote is already ${quote.status}.`);
    if (status === 'accepted' && quote.valid_until < todayLocal()) {
      throw businessRule('QUOTE_EXPIRED', 'This quote has expired. Ask your builder to send it again.');
    }
    await repo.setDecision(db, auth.tenantId, id, status, reason);
    if (status === 'accepted') await settleQuote(db, quote, auth.userId);
    const number = quoteNumberText(quote.quote_number);
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'quote', entityId: id,
      summary: `Client ${status} quote ${number}`, before: { status: 'sent' }, after: { status, total: quote.total, ...(reason && { reason }) } });
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId, 'quotes'), kind: 'quote', link: `/quotes/${id}`,
      title: `${quote.client_name.slice(0, 100)} ${status} quote ${number}`,
      body: status === 'accepted' ? `${quote.title} · ${AUD.format(quote.total)}. ${quote.for_project_id ? `It is in the budget of ${quote.for_project_name}.` : 'The project and its budget are ready.'}` : (reason || quote.title).slice(0, 500) });
  });
  return get(auth, id);
}
