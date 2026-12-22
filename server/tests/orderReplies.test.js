// Supplier replies in the order (E5). Google is played by a fake fetch that holds one conversation.
import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { htmlToText, withoutQuote } from '../src/lib/mail/read.js';
import { seal } from '../src/lib/secretBox.js';
import { createTenant, signedIn } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return { get: (url) => auth(request(app).get(V1 + url)), post: (url, body) => auth(request(app).post(V1 + url)).send(body) };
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
  await api.post(`/orders/${order.id}/send`, { to: 'orders@coastal.example', subject: 'Purchase order', body: 'Please confirm' });
  return order.id;
}
const sync = async (id, who = api) => {
  await query('UPDATE orders SET emails_checked_at = NULL WHERE id = $1', [id]);
  return (await who.post(`/orders/${id}/emails/sync`)).body;
};
const status = async (id) => (await api.get(`/orders/${id}`)).body.order.status;

describe('Supplier replies', () => {
  it('brings a reply into the order once, and marks it Replied', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    // Gmail lists our own email in the conversation too
    gmail.messages.push(gmailMessage(gmail.sent[0].id, { from: MAILBOX, text: 'Please confirm', labels: ['SENT'] }));
    expect((await sync(id)).items).toHaveLength(1);
    expect(await status(id)).toBe('sent');

    gmail.messages.push(gmailMessage(`in-${id}`, { text: 'Confirmed for Thursday.\n\nOn Tue, 22 Dec 2026 at 3:00 pm, Test wrote:\n> Please confirm', file: 'quote.pdf' }));
    await sync(id);
    const { items } = await sync(id);
    expect(items).toHaveLength(2);
    expect(items[1]).toMatchObject({ direction: 'in', from: 'sam@coastal.example', body: 'Confirmed for Thursday.', attachments: ['quote.pdf'] });
    expect(await status(id)).toBe('replied');
    expect(gmail.asked.every((url) => url.includes(`/threads/thread-${gmail.sent[0].id}`))).toBe(true);
  });

  it('answers in the same conversation, to the person who wrote', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    gmail.messages.push(gmailMessage(`in-${id}`, { text: 'Is 7 am fine?' }), gmailMessage(`auto-${id}`, { from: 'mailer-daemon@x.com', text: 'Delayed', headers: { 'Auto-Submitted': 'auto-replied' } }));
    await sync(id);
    const res = await api.post(`/orders/${id}/reply`, { body: 'Yes, thanks' });
    expect(res.status).toBe(201);
    expect(res.body.items.at(-1)).toMatchObject({ direction: 'out', to: 'sam@coastal.example', body: 'Yes, thanks' });
    expect(gmail.sent[1].threadId).toBe(`thread-${gmail.sent[0].id}`);
    expect(gmail.sent[1].text).toContain('Subject: Re: Purchase order');
    expect(gmail.sent[1].text).toMatch(/^In-Reply-To: <auto-|^In-Reply-To: <in-/m);
  });

  it('shows an automatic message without calling it an answer', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    gmail.messages.push(gmailMessage(`away-${id}`, { text: 'I am on holidays', headers: { 'Auto-Submitted': 'auto-replied' } }));
    expect((await sync(id)).items.at(-1)).toMatchObject({ automatic: true, body: 'I am on holidays' });
    expect(await status(id)).toBe('sent');
  });

  it('does not ask Gmail again within a few seconds', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    await Promise.all([1, 2, 3].map(() => api.post(`/orders/${id}/emails/sync`)));
    expect(gmail.asked).toHaveLength(1);
  });

  it('keeps showing the emails when the mailbox cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeGmail();
    const id = await sentOrder();
    fakeGmail({ readStatus: 500 });
    expect(await sync(id)).toMatchObject({ items: [{ direction: 'out' }], problem: `Could not check ${MAILBOX} for new replies.` });
  });

  it('lets a colleague see replies, but only the sender can answer; other businesses see nothing', async () => {
    const gmail = fakeGmail();
    const id = await sentOrder();
    gmail.messages.push(gmailMessage(`in-${id}`, { html: '<p>Yes &amp; thanks</p>' }));
    const colleague = as((await signedIn(app, request, { tenantId, role: 'office_admin' })).token);
    expect(await sync(id, colleague)).toMatchObject({ canReply: false, items: [{}, { body: 'Yes & thanks' }] });
    expect((await colleague.post(`/orders/${id}/reply`, { body: 'Hi' })).body.error.code).toBe('NOT_YOUR_MAILBOX');
    const stranger = as((await signedIn(app, request)).token);
    expect((await stranger.post(`/orders/${id}/emails/sync`)).status).toBe(404);
    expect((await stranger.post(`/orders/${id}/reply`, { body: 'Hi' })).status).toBe(404);
  });

  it('cleans up what mail programs add', () => {
    expect(withoutQuote('Yes\r\n\r\nOn Tue, 22 Dec 2026 at 3:00 pm, A Long Name\r\n<a@b.com> wrote:\r\n> old')).toBe('Yes');
    expect(withoutQuote('Yes\n\nFrom: A\nSent: Tuesday\nTo: B\nold')).toBe('Yes');
    expect(withoutQuote('On site we need 5 more')).toBe('On site we need 5 more');
    expect(withoutQuote('> only a quote')).toBe('> only a quote');
    expect(htmlToText('<style>p{}</style><p>Hi&nbsp;Sam</p><script>x()</script>5 &lt; 6<br>ok')).toBe('Hi Sam\n5 < 6\nok');
  });
});
