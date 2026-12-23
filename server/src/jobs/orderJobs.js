// Work Buildora does by itself (E5, E6, E7). Every job claims its order in the database first,
// so running it twice, or on two servers at once, never sends or announces anything twice.
import { query, withTransaction } from '../db/pool.js';
import { dayText, hourLocal, isWeekend, todayLocal } from '../lib/dates.js';
import { notify, officeIds } from '../lib/notify.js';
import { openMailbox } from '../modules/mail/mail.service.js';
import * as email from '../modules/orders/orderEmail.service.js';
import { orderPeople } from '../modules/orders/orders.repository.js';
import { orderNumberText } from '../modules/orders/orders.service.js';

const OPEN = `('sent', 'replied', 'confirmed', 'dispatched')`;
// The order was sent from a mailbox that is still connected
const MAILBOX_READY = `EXISTS (
  SELECT 1 FROM order_emails e
    JOIN mail_connections c ON c.tenant_id = e.tenant_id AND c.user_id = e.mailbox_user_id AND c.status = 'active'
    JOIN memberships m ON m.tenant_id = c.tenant_id AND m.user_id = c.user_id AND m.status = 'active'
   WHERE e.tenant_id = o.tenant_id AND e.order_id = o.id AND e.provider_thread_id IS NOT NULL)`;

// One access key per mailbox for a whole run, not one per order
function mailboxOpener() {
  const opened = new Map();
  return (who) => {
    const key = `${who.tenantId}:${who.userId}`;
    if (!opened.has(key)) opened.set(key, openMailbox(who));
    return opened.get(key);
  };
}

// One order that fails must not stop the others
async function each(rows, job) {
  let done = 0;
  for (const row of rows) {
    try {
      if (await job(row)) done += 1;
    } catch (err) {
      console.error(`Job for order ${row.id} failed: ${err.message}`);
    }
  }
  return done;
}

// Looks for answers to open orders, the ones that waited longest first
async function checkReplies(tenantId, open) {
  const { rows } = await query(
    `SELECT o.id, o.tenant_id FROM orders o
       JOIN tenants t ON t.id = o.tenant_id AND t.status = 'active'
      WHERE o.status IN ${OPEN} AND o.sent_at > now() - interval '60 days'
        AND (o.emails_checked_at IS NULL OR o.emails_checked_at < now() - interval '4 minutes')
        AND ($1::uuid IS NULL OR o.tenant_id = $1)
        AND ${MAILBOX_READY}
      ORDER BY o.emails_checked_at NULLS FIRST LIMIT 100`, [tenantId]);
  return each(rows, (o) => email.checkForReplies(o.tenant_id, o.id, open));
}

// Weekdays from 8 am to 5 pm, like a person would
async function sendReminders(tenantId, open, now) {
  const today = todayLocal(now);
  const hour = hourLocal(now);
  if (isWeekend(today) || hour < 8 || hour >= 17) return 0;
  const { rows } = await query(
    `SELECT o.id, o.tenant_id FROM orders o
       JOIN tenants t ON t.id = o.tenant_id AND t.status = 'active'
      WHERE o.status = 'sent' AND o.reminder_on <= $2 AND o.deliver_on >= $2 AND ($1::uuid IS NULL OR o.tenant_id = $1)
        AND ${MAILBOX_READY}
      ORDER BY o.reminder_on LIMIT 50`, [tenantId, today]);
  return each(rows, (o) => email.remind(o.tenant_id, o.id, today, open));
}

async function announceOverdue(tenantId, now) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE orders o SET overdue_alerted_at = now()
         FROM suppliers s, projects p, tenants t
        WHERE s.tenant_id = o.tenant_id AND s.id = o.supplier_id AND p.tenant_id = o.tenant_id AND p.id = o.project_id
          AND t.id = o.tenant_id AND t.status = 'active'
          AND o.status IN ${OPEN} AND o.deliver_on < $2 AND o.overdue_alerted_at IS NULL AND ($1::uuid IS NULL OR o.tenant_id = $1)
      RETURNING o.id, o.tenant_id, o.order_number, o.deliver_on, o.created_by, s.business_name, p.name AS project_name`,
      [tenantId, todayLocal(now)]);
    for (const o of rows) {
      await notify(db, {
        tenantId: o.tenant_id, userIds: [...(await officeIds(db, o.tenant_id, 'orders')), ...(await orderPeople(db, o.tenant_id, o.id, [o.created_by]))], kind: 'order_overdue',
        title: `Delivery overdue: ${orderNumberText(o.order_number)}`,
        body: `${o.business_name} was due at ${o.project_name} on ${dayText(o.deliver_on)}.`.slice(0, 500), link: `/orders/${o.id}`,
      });
    }
    return rows.length;
  });
}

// tenantId limits the run to one business (used by tests)
export async function runOrderJobs({ now = new Date(), tenantId = null } = {}) {
  const open = mailboxOpener();
  const replies = await checkReplies(tenantId, open);
  const reminders = await sendReminders(tenantId, open, now);
  const overdue = await announceOverdue(tenantId, now);
  return { replies, reminders, overdue };
}
