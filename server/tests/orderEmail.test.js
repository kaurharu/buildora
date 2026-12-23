// Sending an order from the person's own mailbox (CR-09). Google is played by a fake fetch.
import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { buildEmail } from '../src/lib/mail/send.js';
import { seal } from '../src/lib/secretBox.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    put: (url, body) => auth(request(app).put(V1 + url)).send(body),
  };
};

// Answers the token address and the send address. `sent` collects the emails as text.
function fakeGmail({ token = {}, tokenStatus = 200, send = () => new Response(JSON.stringify({ id: `m-${Math.random()}`, threadId: 'thread-1' })) } = {}) {
  const sent = [];
  vi.stubGlobal('fetch', vi.fn(async (url, options) => {
    if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 'short-lived', ...token }), { status: tokenStatus });
    sent.push(Buffer.from(JSON.parse(options.body).raw, 'base64url').toString());
    return send();
  }));
  return sent;
}

let tenantId;
let person;
let api;
let orderBody;
const email = { to: 'orders@coastal.example', subject: 'Purchase order', body: 'Hi Sam,\n\nPlease confirm.' };
const newOrder = async () => (await api.post('/orders', orderBody)).body.order;
const connect = () => query(
  `INSERT INTO mail_connections (tenant_id, user_id, provider, email, refresh_token_enc) VALUES ($1, $2, 'gmail', 'builder@gmail.example', $3)
   ON CONFLICT (user_id, tenant_id) DO UPDATE SET status = 'active'`,
  [tenantId, person.userId, seal('refresh-1', `mail:${tenantId}:${person.userId}`)]);

beforeAll(async () => {
  tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  person = await signedIn(app, request, { tenantId });
  api = as(person.token);
  const supplier = (await api.post('/suppliers', { businessName: 'Coastal Timber', contactName: 'Sam Lee', email: 'orders@coastal.example' })).body.supplier;
  const category = (await api.post('/material-categories', { name: 'Timber' })).body.items[0];
  const itemType = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0];
  const material = async (name, unitPrice) => (await api.post('/materials', { name, unitPrice, categoryId: category.id, itemTypeId: itemType.id })).body.material;
  const [pine, bolts] = [await material('90x45 pine', '7.80'), await material('Bolts')];
  const project = (await api.post('/projects', { name: 'Lot 12', startDate: '2026-11-01', targetEndDate: '2027-06-30' })).body.project;
  orderBody = { supplierId: supplier.id, projectId: project.id, deliverOn: addDays(todayLocal(), 2), timeOfDay: 'morning', items: [{ materialId: pine.id, quantity: 120 }, { materialId: bolts.id, quantity: 2 }] };
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await pool.end();
});

describe('Order email', () => {
  it('writes the email from the order, and keeps an edited draft until the order changes', async () => {
    const order = await newOrder();
    const first = (await api.get(`/orders/${order.id}/email`)).body;
    expect(first.connection).toBeNull();
    expect(first.email.to).toBe('orders@coastal.example');
    expect(first.email.subject).toBe(`Purchase order ${order.number} from Harbour Build Co`);
    expect(first.email.body).toContain('Hi Sam Lee,');
    expect(first.email.body).toContain('- 120 m: 90x45 pine');
    expect(first.email.body).toContain('your price for: Bolts.');

    expect((await api.put(`/orders/${order.id}/email`, email)).status).toBe(204);
    expect((await api.get(`/orders/${order.id}/email`)).body.email).toEqual(email);
    await api.put(`/orders/${order.id}`, orderBody);
    expect((await api.get(`/orders/${order.id}/email`)).body.email.body).toContain('Hi Sam Lee,');
  });

  it('asks for a mailbox first, and keeps the order a draft', async () => {
    const order = await newOrder();
    expect((await api.post(`/orders/${order.id}/send`, email)).body.error.code).toBe('MAIL_NOT_CONNECTED');
    expect((await api.get(`/orders/${order.id}`)).body.order.status).toBe('draft');
  });

  it('sends once with the PDF attached, even when Send is pressed twice', async () => {
    await connect();
    const sent = fakeGmail();
    const order = await newOrder();
    const results = await Promise.all([1, 2].map(() => api.post(`/orders/${order.id}/send`, email)));
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^From: .*<builder@gmail\.example>/m);
    expect(sent[0]).toContain('To: orders@coastal.example');
    expect(sent[0]).toContain(`filename=${order.number}.pdf`);

    expect((await api.get(`/orders/${order.id}`)).body.order).toMatchObject({ status: 'sent', sentAt: expect.any(String) });
    expect((await api.get(`/orders/${order.id}/emails`)).body.items).toMatchObject([{ direction: 'out', from: 'builder@gmail.example', to: email.to, body: email.body }]);
    const { rows } = await query('SELECT provider_thread_id FROM order_emails WHERE order_id = $1', [order.id]);
    expect(rows[0].provider_thread_id).toBe('thread-1');
    expect((await api.put(`/orders/${order.id}`, orderBody)).body.error.code).toBe('ORDER_SENT');
  });

  it('stays a draft and can be tried again when Gmail refuses or does not answer', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const order = await newOrder();
    fakeGmail({ send: () => new Response('{}', { status: 403 }) });
    expect((await api.post(`/orders/${order.id}/send`, email)).body.error.message).toContain('was not sent');
    fakeGmail({ send: () => { throw new Error('timeout'); } });
    expect((await api.post(`/orders/${order.id}/send`, email)).body.error.message).toContain('Sent folder');
    expect((await api.get(`/orders/${order.id}/email`)).body.email).toEqual(email);
    fakeGmail();
    expect((await api.post(`/orders/${order.id}/send`, email)).status).toBe(200);
  });

  it('asks to connect again when Google has ended the access', async () => {
    const order = await newOrder();
    fakeGmail({ tokenStatus: 400, token: { error: 'invalid_grant' } });
    expect((await api.post(`/orders/${order.id}/send`, email)).body.error.code).toBe('MAIL_EXPIRED');
    expect((await api.get('/mail-connections')).body.connection.status).toBe('expired');
    await connect();
  });

  it('checks the form and the delivery date', async () => {
    const order = await newOrder();
    const bad = await api.post(`/orders/${order.id}/send`, { to: 'a@b.com, c@d.com', subject: 'One\nBcc: x@y.com', body: ' ' });
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['body', 'subject', 'to']);
    await query('UPDATE orders SET deliver_on = $2 WHERE id = $1', [order.id, addDays(todayLocal(), -1)]);
    expect((await api.post(`/orders/${order.id}/send`, email)).body.error.code).toBe('DELIVERY_DATE_PASSED');
  });

  it('keeps emails inside the business and the assigned projects', async () => {
    const order = await newOrder();
    const other = as((await signedIn(app, request)).token);
    const person = await signedIn(app, request, { tenantId, role: 'supervisor' });
    await openOrders(tenantId, person.userId); // on another project
    const supervisor = as(person.token);
    for (const who of [other, supervisor]) {
      expect((await who.get(`/orders/${order.id}/email`)).status).toBe(404);
      expect((await who.get(`/orders/${order.id}/emails`)).status).toBe(404);
      expect((await who.post(`/orders/${order.id}/send`, email)).status).toBe(404);
    }
  });

  it('cannot be tricked into an extra header', async () => {
    const text = (await buildEmail({ from: { name: 'A\r\nBcc: x@y.com', address: 'a@b.com' }, to: 'c@d.com', subject: 'Hi\r\nBcc: x@y.com', text: 'x' })).toString();
    expect(text.split('\r\n\r\n')[0]).not.toMatch(/^Bcc:/m);
  });
});
