// The order email (CR-09, 2.9): written for the person, edited by them, sent from their own mailbox
import { query, withTransaction } from '../../db/pool.js';
import { AppError, businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, isWeekend, todayLocal } from '../../lib/dates.js';
import { notify } from '../../lib/notify.js';
import { MailProviderError } from '../../lib/mail/providers.js';
import { readThread } from '../../lib/mail/read.js';
import { buildEmail, sendEmail } from '../../lib/mail/send.js';
import * as mail from '../mail/mail.service.js';
import * as repo from './orders.repository.js';
import * as orders from './orders.service.js';
import { TIMES } from './purchaseOrderPdf.js';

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

// Sends one email for an order that is already claimed, and gives the claim back if it fails.
// No database transaction is held open while we wait for Google or Microsoft.
async function deliver(auth, id, write, threadId, open = mail.openMailbox) {
  let mailbox;
  try {
    mailbox = await open(auth);
    const message = await buildEmail(await write(mailbox, await repo.findSender(auth)));
    const { messageId, threadId: thread } = await sendEmail(mailbox.provider, mailbox.accessToken, message, threadId);
    return { direction: 'out', provider: mailbox.provider, mailboxUserId: auth.userId, messageId, threadId: thread || threadId, from: mailbox.email };
  } catch (err) {
    await repo.setSending({ query }, auth.tenantId, id, false);
    if (!(err instanceof MailProviderError)) throw err;
    console.error('Order email failed:', err.message);
    const name = mail.PROVIDER_NAMES[mailbox.provider];
    const failure = new AppError(502, 'MAIL_NOT_SENT', err.unsure
      ? `${name} did not answer. Look in your Sent folder before you try again.`
      : `${name} did not accept the email, so it was not sent. Please try again.`);
    failure.unsure = Boolean(err.unsure);
    throw failure;
  }
}

// Two days after sending, moved off the weekend, and always before the delivery day. Too close: no reminder.
export function reminderDate(today, deliverOn) {
  let date = addDays(today, 2);
  while (isWeekend(date)) date = addDays(date, 1);
  if (date >= deliverOn) date = addDays(deliverOn, -1);
  return date > today ? date : null;
}

export async function send(auth, id, { remind: wantsReminder, ...email }) {
  // 1. Claim the order, so pressing Send twice (or on two screens) sends one email
  await withTransaction(async (db) => {
    const row = await orders.lockDraft(db, auth, id);
    if (row.project_status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed, so the order cannot be sent.');
    if (row.deliver_on < todayLocal()) throw businessRule('DELIVERY_DATE_PASSED', 'The delivery date has passed. Edit the order and choose a new date first.');
    await repo.saveEmailDraft(db, auth.tenantId, id, email); // nothing typed is lost if sending fails
    await repo.setSending(db, auth.tenantId, id, true);
  });

  // 2. Send it
  const sent = await deliver(auth, id, async (mailbox, sender) => {
    const { fileName, file } = await orders.drawPdf(auth, { ...(await orders.get(auth, id)), status: 'sent' });
    return {
      from: { name: sender.full_name, address: mailbox.email }, to: email.to, subject: email.subject, text: email.body,
      attachments: [{ filename: fileName, content: file, contentType: 'application/pdf' }],
    };
  });

  // 3. Record it
  await withTransaction(async (db) => {
    await repo.markSent(db, auth.tenantId, id);
    await repo.insertEmail(db, auth.tenantId, id, { ...sent, ...email });
    const row = await repo.findOrder(auth, id, db);
    if (wantsReminder) await repo.setReminder(db, auth.tenantId, id, reminderDate(todayLocal(), row.deliver_on));
    await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'order', entityId: id,
      summary: `Sent order ${orders.orderNumberText(row.order_number)} to ${email.to}`, before: { status: 'draft' }, after: { status: 'sent' } });
  });
  return orders.get(auth, id);
}

async function findConversation(auth, id) {
  if (!(await repo.findOrder(auth, id))) throw errors.notFound('Order');
  return repo.listEmails(auth.tenantId, id);
}

function conversationView(auth, rows, problem = null) {
  return {
    items: rows.map((e) => ({
      id: e.id, direction: e.direction, from: e.from_email, to: e.to_email, subject: e.subject, body: e.body_text, attachments: e.attachment_names, automatic: e.is_automatic, sentAt: e.sent_at,
    })),
    canReply: rows[0]?.mailbox_user_id === auth.userId,
    mailboxName: rows[0]?.mailbox_name ?? null,
    problem,
  };
}

export async function list(auth, id) {
  return conversationView(auth, await findConversation(auth, id));
}

// Reads the conversation in the mailbox the order was sent from and saves what is new.
// Returns true when the supplier has written since the last check. viewerId is the person looking right now.
async function fetchReplies(tenantId, id, first, open, viewerId = null) {
  const mailbox = await open({ tenantId, userId: first.mailbox_user_id });
  if (mailbox.email.toLowerCase() !== first.from_email.toLowerCase()) {
    throw businessRule('OTHER_MAILBOX', `Replies go to ${first.from_email}, which is no longer connected.`);
  }
  const messages = await readThread(mailbox, first.provider_thread_id);
  return withTransaction(async (db) => {
    const added = [];
    for (const m of messages) {
      const isNew = await repo.insertEmail(db, tenantId, id, { ...m, provider: mailbox.provider, mailboxUserId: first.mailbox_user_id, threadId: first.provider_thread_id });
      // An "I am on holidays" message is shown, but it is not an answer
      if (isNew && m.direction === 'in' && !m.automatic) added.push(m);
    }
    if (messages.some((m) => m.direction === 'in' && !m.automatic)) await repo.markReplied(db, tenantId, id);
    if (added.length) {
      const order = await repo.findOrder(systemUser(tenantId), id, db);
      await notify(db, {
        tenantId, userIds: await repo.orderPeople(db, tenantId, id, [first.mailbox_user_id]), exceptUserId: viewerId, kind: 'order_reply', link: `/orders/${id}`,
        title: `${order.supplier_name} replied to ${orders.orderNumberText(order.order_number)}`.slice(0, 200), body: added.at(-1).body.slice(0, 200) || null,
      });
    }
    return added.length > 0;
  });
}

// The jobs act for the business, not for a person, so no project limits apply
const systemUser = (tenantId) => ({ tenantId, role: 'owner', userId: null });
const firstWithThread = (rows) => rows.find((e) => e.provider_thread_id);

// Everyone who may see the order sees its replies.
// A mailbox problem is told to the person, but never hides the emails we already have.
export async function sync(auth, id) {
  const rows = await findConversation(auth, id);
  const first = firstWithThread(rows);
  if (!first || !(await repo.claimCheck(auth.tenantId, id))) return conversationView(auth, rows);
  try {
    await fetchReplies(auth.tenantId, id, first, mail.openMailbox, auth.userId);
    return list(auth, id);
  } catch (err) {
    if (err instanceof MailProviderError) console.error('Could not read replies:', err.message);
    else if (!(err instanceof AppError)) throw err;
    const tell = err.code === 'OTHER_MAILBOX' || (err instanceof AppError && first.mailbox_user_id === auth.userId);
    return conversationView(auth, rows, tell ? err.message : `Could not check ${first.from_email} for new replies.`);
  }
}

// Background job: the same check without anyone looking
export async function checkForReplies(tenantId, id, open) {
  if (!(await repo.claimCheck(tenantId, id))) return false;
  return fetchReplies(tenantId, id, firstWithThread(await repo.listEmails(tenantId, id)), open);
}

// Background job (E6): one friendly reminder in the same conversation, from the person who sent the order
export async function remind(tenantId, id, today, open) {
  const rows = await repo.listEmails(tenantId, id);
  const first = firstWithThread(rows);
  if (!first) return false;
  // Look once more, so nobody is reminded who has just answered. If we cannot look, we do not remind.
  if (await fetchReplies(tenantId, id, first, open)) return false;
  if (!(await repo.claimReminder(tenantId, id, today))) return false;

  const auth = { tenantId, userId: first.mailbox_user_id };
  const order = await repo.findOrder(systemUser(tenantId), id);
  const number = orders.orderNumberText(order.order_number);
  const { supplier_contact: contact } = await repo.findParties(tenantId, order.supplier_id);
  const to = first.to_email;
  const subject = /^re:/i.test(first.subject) ? first.subject : `Re: ${first.subject}`;
  let body;
  let sent;
  try {
    sent = await deliver(auth, id, (mailbox, sender) => {
      body = [
        `Hi ${contact || order.supplier_name},`,
        `Just checking that you received our purchase order ${number}, for delivery on ${dayText(order.deliver_on)}. Could you please reply to confirm it?`,
        ['Kind regards,', sender.full_name, sender.business_name, sender.phone].filter(Boolean).join('\n'),
      ].join('\n\n');
      return { from: { name: sender.full_name, address: mailbox.email }, to, subject, text: body, inReplyTo: rows.findLast((e) => e.rfc_message_id)?.rfc_message_id };
    }, first.provider_thread_id, open);
  } catch (err) {
    // Surely not sent: try again tomorrow. Not sure: never risk a second one.
    if (!err.unsure) await repo.setReminder({ query }, tenantId, id, addDays(today, 1));
    throw err;
  }
  await withTransaction(async (db) => {
    await repo.markReminded(db, tenantId, id);
    if (sent.messageId) await repo.insertEmail(db, tenantId, id, { ...sent, to, subject, body });
    await recordAudit(db, { tenantId, actorUserId: null, action: 'update', entityType: 'order', entityId: id,
      summary: `Buildora sent a reminder for order ${number} to ${to}`, before: { reminded: false }, after: { reminded: true } });
    await notify(db, { tenantId, userIds: await repo.orderPeople(db, tenantId, id, [first.mailbox_user_id]), kind: 'order_reminder', link: `/orders/${id}`,
      title: `Reminder sent for ${number}`, body: `${order.supplier_name} had not replied yet.`.slice(0, 500) });
  });
  return true;
}

export async function reply(auth, id, { body }) {
  const rows = await findConversation(auth, id);
  const first = rows[0];
  if (!first) throw businessRule('ORDER_NOT_SENT', 'Send the order first.');
  if (first.mailbox_user_id !== auth.userId) {
    throw businessRule('NOT_YOUR_MAILBOX', `This conversation is in the mailbox of ${first.mailbox_name}, so only they can reply.`);
  }
  const { connection } = await mail.get(auth);
  if (connection && connection.email.toLowerCase() !== first.from_email.toLowerCase()) {
    throw businessRule('OTHER_MAILBOX', `This order was sent from ${first.from_email}. Connect that mailbox to reply.`);
  }
  if (!(await repo.claimSending(auth.tenantId, id))) throw businessRule('ORDER_SENDING', 'An email for this order is being sent right now. Try again in a moment.');

  const last = rows.findLast((e) => e.direction === 'in' && !e.is_automatic);
  const to = last?.from_email || first.to_email;
  const subject = /^re:/i.test(first.subject) ? first.subject : `Re: ${first.subject}`;
  const inReplyTo = rows.findLast((e) => e.rfc_message_id)?.rfc_message_id;
  const sent = await deliver(auth, id, (mailbox, sender) =>
    ({ from: { name: sender.full_name, address: mailbox.email }, to, subject, text: body, inReplyTo }), first.provider_thread_id);
  await withTransaction(async (db) => {
    await repo.setSending(db, auth.tenantId, id, false);
    // Without an id (Microsoft was slow to file it) the next check for replies brings it in
    if (sent.messageId) await repo.insertEmail(db, auth.tenantId, id, { ...sent, to, subject, body });
  });
  return list(auth, id);
}
