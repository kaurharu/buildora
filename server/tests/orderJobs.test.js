// Jobs that run by themselves (E5, E6, E7). Google is played by a fake fetch that holds one conversation.
import { describe, it, expect, afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { runOrderJobs } from '../src/jobs/orderJobs.js';
import { startJobs } from '../src/jobs/scheduler.js';
import { reminderDate } from '../src/modules/orders/orderEmail.service.js';
import { seal } from '../src/lib/secretBox.js';
import { createTenant, signedIn } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return { delete: (url) => auth(request(app).delete(V1 + url)), get: (url) => auth(request(app).get(V1 + url)), post: (url, body) => auth(request(app).post(V1 + url)).send(body) };
};
const MAILBOX = 'builder@gmail.example';
const b64 = (text) => Buffer.from(text).toString('base64url');

function gmailMessage(id, { from = 'Sam Lee <sam@coastal.example>', text, html, labels = ['INBOX'], headers = {}, file } = {}) {
  const part = html ? { mimeType: 'text/html', body: { data: b64(html) } } : { mimeType: 'text/plain', body: { data: b64(text) } };
  return {
    id, labelIds: labels, internalDate: String(Date.now()),
    payload: {
      mimeType: 'multipart/mixed',
      headers: Object.entries({ From: from, To: MAILBOX, Subject: 'Re: Purchase order', 'Message-ID': `<${id}@mail>`, ...headers }).map(([name, value]) => ({ name, value })),
      parts: [part, ...(file ? [{ mimeType: 'application/pdf', filename: file, body: { attachmentId: 'x' } }] : [])],
    },
  };
}

// Returns { messages, sent, asked }: push into messages to make a reply arrive
function fakeGmail({ readStatus = 200 } = {}) {
  const box = { messages: [], sent: [], asked: [] };
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 't' }));
    if (url.endsWith('/messages/send')) {
      const body = JSON.parse(options.body);
      const id = `out-${crypto.randomUUID()}`;
      box.sent.push({ id, threadId: body.threadId, text: Buffer.from(body.raw, 'base64url').toString() });
      return new Response(JSON.stringify({ id, threadId: body.threadId || `thread-${id}` }));
    }
    box.asked.push(url);
    return new Response(JSON.stringify({ messages: box.messages }), { status: readStatus });
  }));
  return box;
}

let tenantId;
let person;
let api;
let orderBody;
beforeAll(async () => {
  tenantId = await createTenant();
  person = await signedIn(app, request, { tenantId });
  api = as(person.token);
  await query(`INSERT INTO mail_connections (tenant_id, user_id, provider, email, refresh_token_enc) VALUES ($1, $2, 'gmail', $3, $4)`,
    [tenantId, person.userId, MAILBOX, seal('r', `mail:${tenantId}:${person.userId}`)]);
  const supplier = (await api.post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier;
  const category = (await api.post('/material-categories', { name: 'Timber' })).body.items[0];
  const itemType = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0];
  const pine = (await api.post('/materials', { name: 'Pine', categoryId: category.id, itemTypeId: itemType.id })).body.material;
  const project = (await api.post('/projects', { name: 'Lot 12', startDate: '2026-11-01', targetEndDate: '2027-06-30' })).body.project;
  orderBody = { supplierId: supplier.id, projectId: project.id, deliverOn: addDays(todayLocal(), 2), items: [{ materialId: pine.id, quantity: 1 }] };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await pool.end();
});

async function sentOrder() {
  const { order } = (await api.post('/orders', orderBody)).body;
  await api.post(`/orders/${order.id}/send`, { to: 'orders@coastal.example', subject: 'Purchase order', body: 'Please confirm', remind: true });
  return order.id;
}
const status = async (id) => (await api.get(`/orders/${id}`)).body.order.status;

// A Wednesday at 10 am in Brisbane
const WORKDAY = new Date('2027-01-06T00:00:00Z');
const run = async (id, now = WORKDAY) => {
  await query('UPDATE orders SET emails_checked_at = NULL WHERE id = $1', [id]);
  return runOrderJobs({ tenantId, now });
};
// Moves the order to the time of the fake clock, with a reminder due
const due = (id) => query(`UPDATE orders SET reminder_on = '2027-01-06', deliver_on = '2027-01-08' WHERE id = $1`, [id]);
const alerts = async (kind, id) => (await api.get('/notifications')).body.items.filter((n) => n.kind === kind && (!id || n.link === `/orders/${id}`));
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});
beforeEach(() => query(`UPDATE orders SET status = 'delivered', delivered_on = deliver_on WHERE tenant_id = $1`, [tenantId])); // only this test's order is open

describe('Order jobs', () => {
  it('finds a reply by itself and tells the sender once', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    gmail.messages.push(gmailMessage(`in-${id}`, { text: 'Confirmed' }));
    expect((await run(id)).replies).toBe(1);
    expect((await run(id)).replies).toBe(0);
    expect(await status(id)).toBe('replied');
    expect(await alerts('order_reply', id)).toMatchObject([{ title: expect.stringMatching(/^Coastal Timber replied to PO-/), body: 'Confirmed' }]);
  });

  it('reminds a quiet supplier once, in the same conversation, even when two runs meet', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    await due(id);
    await Promise.all([run(id), run(id)]);
    await run(id);
    expect(gmail.sent).toHaveLength(2); // the order and one reminder
    expect(gmail.sent[1].threadId).toBe(`thread-${gmail.sent[0].id}`);
    expect(gmail.sent[1].text).toContain('Just checking that you received our purchase order');
    expect(await status(id)).toBe('sent');
    expect(await alerts('order_reminder', id)).toHaveLength(1);
  });

  it('does not remind someone who has just answered, at night, on a weekend, or when cancelled', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    await due(id);
    await run(id, new Date('2027-01-06T10:00:00Z')); // 8 pm
    await query(`UPDATE orders SET reminder_on = '2027-01-02' WHERE id = $1`, [id]);
    await run(id, new Date('2027-01-03T00:00:00Z')); // Sunday
    expect((await api.delete(`/orders/${id}/reminder`)).body.order.reminderOn).toBeNull();
    await run(id);
    expect(gmail.sent).toHaveLength(1);

    await due(id);
    gmail.messages.push(gmailMessage(`in-${id}`, { text: 'Yes' }));
    await run(id);
    expect(gmail.sent).toHaveLength(1);
    expect(await status(id)).toBe('replied');
  });

  it('does not remind when the mailbox cannot be read, and asks once to connect it again', async () => {
    quiet();
    fakeGmail();
    const id = await sentOrder();
    await due(id);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 })));
    expect(await run(id)).toMatchObject({ replies: 0, reminders: 0 });
    await run(id);
    expect(await alerts('mailbox_expired')).toHaveLength(1);
    await query(`UPDATE mail_connections SET status = 'active' WHERE tenant_id = $1`, [tenantId]);
    expect((await api.get(`/orders/${id}`)).body.order.reminderOn).toBe('2027-01-06'); // still waiting
  });

  it('tries a refused reminder again the next day', async () => {
    quiet();
    const gmail = fakeGmail();
    const id = await sentOrder();
    await due(id);
    const google = fetch;
    vi.stubGlobal('fetch', vi.fn(async (url, options) => (url.endsWith('/messages/send') ? new Response('{}', { status: 400 }) : google(url, options))));
    expect((await run(id)).reminders).toBe(0);
    expect((await api.get(`/orders/${id}`)).body.order.reminderOn).toBe('2027-01-07');
    vi.stubGlobal('fetch', google);
    expect((await run(id, new Date('2027-01-07T00:00:00Z'))).reminders).toBe(1);
    expect(gmail.sent).toHaveLength(2);
  });

  it('announces a late delivery once', async () => {
    fakeGmail();
    const id = await sentOrder();
    await query(`UPDATE orders SET deliver_on = '2027-01-05' WHERE id = $1`, [id]);
    expect((await run(id, new Date('2027-01-05T06:00:00Z'))).overdue).toBe(0); // still the day itself
    expect((await run(id)).overdue).toBe(1);
    expect((await run(id)).overdue).toBe(0);
    expect(await alerts('order_overdue', id)).toMatchObject([{ body: 'Coastal Timber was due at Lot 12 on Tuesday 5 January 2027.' }]);
  });

  it('chooses a sensible day for the reminder', () => {
    expect(reminderDate('2026-12-22', '2027-01-06')).toBe('2026-12-24');
    expect(reminderDate('2026-12-24', '2027-01-06')).toBe('2026-12-28'); // Saturday moves to Monday
    expect(reminderDate('2026-12-22', '2026-12-24')).toBe('2026-12-23'); // before the delivery
    expect(reminderDate('2026-12-22', '2026-12-23')).toBeNull();
  });

  it('keeps running every 5 minutes, also after a failure', async () => {
    quiet();
    vi.useFakeTimers();
    const job = vi.fn().mockRejectedValueOnce(new Error('no database')).mockResolvedValue({ replies: 0, reminders: 0, overdue: 0 });
    const next = vi.fn().mockResolvedValue({ payrollReminders: 0 });
    const stop = startJobs([job, next]);
    await vi.advanceTimersByTimeAsync(10_000 + 2 * 300_000);
    expect(job).toHaveBeenCalledTimes(3);
    expect(next).toHaveBeenCalledTimes(3); // also when the job before it failed
    stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(job).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});
