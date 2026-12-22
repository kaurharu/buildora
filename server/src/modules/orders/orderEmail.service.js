// The order email (CR-09, 2.9): written for the person, edited by them, sent from their own mailbox
import { withTransaction } from '../../db/pool.js';
import { AppError, businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { MailProviderError } from '../../lib/mail/providers.js';
import { buildEmail, sendEmail } from '../../lib/mail/send.js';
import * as mail from '../mail/mail.service.js';
import * as repo from './orders.repository.js';
import * as orders from './orders.service.js';
import { dayText, TIMES } from './purchaseOrderPdf.js';

function writeEmail(order, sender, contactName) {
  const unpriced = order.items.filter((i) => i.unitPrice === null).map((i) => i.name);
  const body = [
    `Hi ${contactName || order.supplierName},`,
    `Please find attached our purchase order ${order.number} for ${order.projectName}.`,
    [`Deliver to: ${order.deliveryAddress || 'address to be confirmed'}`, `Deliver on: ${dayText(order.deliverOn)}${TIMES[order.timeOfDay]}`].join('\n'),
    order.items.map((i) => `- ${Number(i.quantity)} ${i.unit}: ${i.name}`).join('\n'),
    unpriced.length > 0 && `Please send us your price for: ${unpriced.join(', ')}.`,
    order.notes,
    'Please reply to this email to confirm the order and the delivery date.',
    ['Kind regards,', sender.full_name, sender.business_name, sender.phone].filter(Boolean).join('\n'),
  ].filter(Boolean).join('\n\n');
  return { to: order.supplierEmail, subject: `Purchase order ${order.number} from ${sender.business_name}`, body: body.slice(0, 10_000) };
}

export async function getDraft(auth, id) {
  const row = await repo.findOrder(auth, id);
  if (!row) throw errors.notFound('Order');
  const [order, sender, parties, { connection }] = await Promise.all([
    orders.get(auth, id), repo.findSender(auth), repo.findParties(auth.tenantId, row.supplier_id), mail.get(auth),
  ]);
  const saved = row.email_body && { to: row.email_to, subject: row.email_subject, body: row.email_body };
  return { order: { number: order.number, status: order.status }, connection, email: saved || writeEmail(order, sender, parties.supplier_contact) };
}

export async function saveDraft(auth, id, email) {
  await withTransaction(async (db) => {
    await orders.lockDraft(db, auth, id);
    await repo.saveEmailDraft(db, auth.tenantId, id, email);
  });
}

export async function send(auth, id, email) {
  // 1. Claim the order, so pressing Send twice (or on two screens) sends one email
  await withTransaction(async (db) => {
    const row = await orders.lockDraft(db, auth, id);
    if (row.project_status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed, so the order cannot be sent.');
    if (row.deliver_on < todayLocal()) throw businessRule('DELIVERY_DATE_PASSED', 'The delivery date has passed. Edit the order and choose a new date first.');
    await repo.saveEmailDraft(db, auth.tenantId, id, email); // nothing typed is lost if sending fails
    await repo.setSending(db, auth.tenantId, id, true);
  });

  // 2. Send it. No database transaction is held open while we wait for Google or Microsoft.
  let mailbox;
  let sent;
  try {
    mailbox = await mail.openMailbox(auth);
    const [order, sender] = await Promise.all([orders.get(auth, id), repo.findSender(auth)]);
    const { fileName, file } = await orders.drawPdf(auth, { ...order, status: 'sent' });
    const message = await buildEmail({
      from: { name: sender.full_name, address: mailbox.email }, to: email.to, subject: email.subject, text: email.body,
      attachments: [{ filename: fileName, content: file, contentType: 'application/pdf' }],
    });
    sent = await sendEmail(mailbox.provider, mailbox.accessToken, message);
  } catch (err) {
    await withTransaction((db) => repo.setSending(db, auth.tenantId, id, false));
    if (!(err instanceof MailProviderError)) throw err;
    console.error('Order email failed:', err.message);
    const name = mail.PROVIDER_NAMES[mailbox.provider];
    throw new AppError(502, 'MAIL_NOT_SENT', err.unsure
      ? `${name} did not answer. Look in your Sent folder before you try again.`
      : `${name} did not accept the email, so it was not sent. Please try again.`);
  }

  // 3. Record it
  await withTransaction(async (db) => {
    await repo.markSent(db, auth.tenantId, id);
    await repo.insertEmail(db, auth.tenantId, id, {
      direction: 'out', provider: mailbox.provider, mailboxUserId: auth.userId, ...sent, from: mailbox.email, ...email,
    });
    const row = await repo.findOrder(auth, id, db);
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'order', entityId: id,
      summary: `Sent order ${orders.orderNumberText(row.order_number)} to ${email.to}`, before: { status: 'draft' }, after: { status: 'sent' } });
  });
  return orders.get(auth, id);
}

export async function list(auth, id) {
  if (!(await repo.findOrder(auth, id))) throw errors.notFound('Order');
  const rows = await repo.listEmails(auth.tenantId, id);
  return { items: rows.map((e) => ({ id: e.id, direction: e.direction, from: e.from_email, to: e.to_email, subject: e.subject, body: e.body_text, sentAt: e.sent_at })) };
}
