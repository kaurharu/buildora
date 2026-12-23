// Invoices to clients (K1): gapless numbers, frozen once issued, and the contents the ATO asks for
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
const today = todayLocal();
const ABN = '51824753556'; // the worked example of the Australian Business Register

async function newBusiness({ gst = true, abn = ABN } = {}) {
  const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  await query('UPDATE tenants SET gst_registered = $2, abn = $3, business_address = $4 WHERE id = $1', [tenantId, gst, abn, '1 Quay St, Sydney']);
  const owner = await signedIn(app, request, { tenantId });
  const client = await signedIn(app, request, { tenantId, role: 'client' });
  const projectId = (await as(owner).post('/projects', { name: '12 Wattle St', suburb: 'Paddington', state: 'QLD', postcode: '4064', startDate: '2027-02-01', targetEndDate: '2027-08-30' })).body.project.id;
  await as(owner).post(`/projects/${projectId}/assignments`, { userId: client.userId });
  const body = (extra) => ({
    projectId, clientId: client.userId, dueOn: addDays(today, 14), paymentDetails: 'BSB 000-000, account 12345678', notes: '',
    lines: [{ description: 'Slab stage', amount: '$10,580.05' }, { description: 'Site fence', amount: '100' }], ...extra,
  });
  const draft = async (extra) => (await as(owner).post('/invoices', body(extra))).body.invoice;
  const issued = async (extra) => (await as(owner).post(`/invoices/${(await draft(extra)).id}/issue`)).body.invoice;
  return { tenantId, owner, client, projectId, body, draft, issued };
}

let b;
beforeAll(async () => { b = await newBusiness(); });
afterAll(() => pool.end());

describe('Invoices (K1)', () => {
  it('writes a draft without a number, and hides it from the client', async () => {
    const invoice = await b.draft();
    expect(invoice).toMatchObject({ number: null, status: 'draft', title: 'Tax invoice', buyerName: 'Test client', gstRate: 10, subtotal: '10680.05', gst: '1068.01', total: '11748.06', issuedOn: null });
    const changed = await as(b.owner).put(`/invoices/${invoice.id}`, b.body({ lines: [{ description: 'Deposit', amount: '500' }] }));
    expect(changed.body.invoice).toMatchObject({ total: '550.00', lines: [{ description: 'Deposit', amount: '500.00' }] });
    expect((await as(b.client).get(`/invoices/${invoice.id}`)).status).toBe(404);
    expect((await as(b.client).get('/invoices')).body.items).toEqual([]);
    expect((await as(b.owner).delete(`/invoices/${invoice.id}`)).status).toBe(204);
  });

  it('issues it with a number and today’s date, and tells the client', async () => {
    const invoice = await b.issued();
    expect(invoice).toMatchObject({ number: 'INV-0001', status: 'issued', issuedOn: today, overdue: false });
    expect((await as(b.client).get(`/invoices/${invoice.id}`)).body.invoice).toMatchObject({
      number: 'INV-0001', title: 'Tax invoice', seller: { name: 'Harbour Build Co', abn: ABN, address: '1 Quay St, Sydney' }, buyerName: 'Test client', jobAddress: 'Paddington, QLD 4064', gst: '1068.01',
    });
    expect((await as(b.client).get('/notifications')).body.items[0]).toMatchObject({ kind: 'invoice', title: 'New invoice from Harbour Build Co', body: 'INV-0001 · 12 Wattle St · $11,748.06', link: `/invoices/${invoice.id}` });
    for (const res of [await as(b.owner).put(`/invoices/${invoice.id}`, b.body()), await as(b.owner).delete(`/invoices/${invoice.id}`), await as(b.owner).post(`/invoices/${invoice.id}/issue`)]) {
      expect(res.body.error.code).toBe('INVOICE_ISSUED');
    }
    expect((await as(b.owner).delete(`/projects/${b.projectId}`)).body.error.code).toBe('PROJECT_HAS_INVOICES');
  });

  it('gives numbers without gaps or doubles, even when several are issued at once', async () => {
    const s = await newBusiness();
    const drafts = [await s.draft(), await s.draft(), await s.draft(), await s.draft()];
    await as(s.owner).delete(`/invoices/${drafts.pop().id}`);
    const done = await Promise.all(drafts.map((d) => as(s.owner).post(`/invoices/${d.id}/issue`)));
    expect(done.map((r) => r.body.invoice.number).sort()).toEqual(['INV-0001', 'INV-0002', 'INV-0003']);
  });

  it('never changes an issued invoice, whatever happens to the business or the client later', async () => {
    const s = await newBusiness();
    const before = await s.issued();
    await query(`UPDATE tenants SET business_name = 'New Name', abn = '53004085616', business_address = NULL, gst_registered = false WHERE id = $1`, [s.tenantId]);
    await query(`UPDATE client_profiles SET full_name = 'Married Name' WHERE user_id = $1`, [s.client.userId]);
    await query(`UPDATE projects SET name = 'Renamed' WHERE id = $1`, [s.projectId]);
    expect((await as(s.owner).get(`/invoices/${before.id}`)).body.invoice).toEqual(before);
    expect(await s.draft()).toMatchObject({ title: 'Invoice', gst: '0.00', buyerName: 'Married Name', jobName: 'Renamed' });
  });

  it('does not issue without a valid ABN, and calls it a plain invoice without GST registration', async () => {
    const s = await newBusiness({ gst: false, abn: null });
    const { id } = await s.draft();
    expect((await as(s.owner).post(`/invoices/${id}/issue`)).body.error.code).toBe('ABN_MISSING');
    await query(`UPDATE tenants SET abn = '51824753557' WHERE id = $1`, [s.tenantId]); // one digit wrong
    expect((await as(s.owner).post(`/invoices/${id}/issue`)).body.error.code).toBe('ABN_MISSING');
    await query('UPDATE tenants SET abn = $2 WHERE id = $1', [s.tenantId, ABN]);
    expect((await as(s.owner).post(`/invoices/${id}/issue`)).body.invoice).toMatchObject({ number: 'INV-0001', title: 'Invoice', gst: '0.00', total: '10680.05' });
  });

  it('knows the clients of the project and what is left of the contract', async () => {
    const s = await newBusiness();
    await as(s.owner).put(`/projects/${s.projectId}/budget`, { targetAmount: '50000', contractPrice: '60000' });
    await s.issued();
    await s.draft(); // not billed yet
    expect((await as(s.owner).get(`/invoices/defaults/${s.projectId}`)).body).toEqual({
      gstRate: 10, clients: [{ id: s.client.userId, fullName: 'Test client' }], contractPrice: '60000.00', invoiced: '10680.05', paymentDetails: 'BSB 000-000, account 12345678',
    });
  });

  it('shows a message on each wrong field and line', async () => {
    const wrong = await as(b.owner).post('/invoices', b.body({ projectId: '', clientId: '', dueOn: '', lines: [{ description: 'Ok', amount: '5' }, { description: '', amount: '0' }] }));
    expect(Object.keys(wrong.body.error.fields).sort()).toEqual(['clientId', 'dueOn', 'lines.1.amount', 'lines.1.description', 'projectId']);
    const stranger = await signedIn(app, request, { tenantId: b.tenantId, role: 'client' }); // a client, but not of this project
    const later = await as(b.owner).post('/invoices', b.body({ clientId: stranger.userId, dueOn: addDays(today, -1) }));
    expect(Object.keys(later.body.error.fields).sort()).toEqual(['clientId', 'dueOn']);
  });

  it('records a payment once, and can take it back', async () => {
    const { id } = await b.issued();
    const pay = (paidOn, login = b.owner) => as(login).post(`/invoices/${id}/paid`, { paidOn });
    expect((await pay(addDays(today, 1))).body.error.fields).toHaveProperty('paidOn');
    expect((await pay(addDays(today, -1))).body.error.fields).toHaveProperty('paidOn');
    expect((await pay(today, b.client)).status).toBe(403);
    expect((await pay(today)).body.invoice).toMatchObject({ status: 'paid', paidOn: today });
    expect((await pay(today)).body.error.code).toBe('INVOICE_CHANGED');
    expect((await as(b.client).get(`/invoices/${id}`)).body.invoice.status).toBe('paid');
    expect((await as(b.owner).post(`/invoices/${id}/cancel`, { reason: 'Too late' })).body.error.code).toBe('INVOICE_CHANGED');
    expect((await as(b.owner).delete(`/invoices/${id}/paid`)).body.invoice).toMatchObject({ status: 'issued', paidOn: null });
  });

  it('cancels with a reason: the number stays, the client is told, and it no longer counts as billed', async () => {
    const s = await newBusiness();
    const { id } = await s.issued();
    expect((await as(s.owner).post(`/invoices/${id}/cancel`, { reason: ' ' })).body.error.fields).toHaveProperty('reason');
    expect((await as(s.owner).post(`/invoices/${id}/cancel`, { reason: 'Wrong amount' })).body.invoice).toMatchObject({ number: 'INV-0001', status: 'cancelled', cancelledOn: today, cancelReason: 'Wrong amount', total: '11748.06' });
    expect((await as(s.client).get('/notifications')).body.items[0]).toMatchObject({ title: 'INV-0001 was cancelled' });
    expect((await as(s.owner).get(`/invoices/defaults/${s.projectId}`)).body.invoiced).toBe('0.00');
    expect((await s.issued()).number).toBe('INV-0002');
    expect((await as(s.client).get(`/invoices/${id}/pdf`)).status).toBe(200);
  });

  it('is private to the business and to the client it is for', async () => {
    const { id } = await b.issued();
    const other = await newBusiness();
    const neighbour = await signedIn(app, request, { tenantId: b.tenantId, role: 'client' });
    for (const login of [other.owner, other.client, neighbour]) {
      expect((await as(login).get(`/invoices/${id}`)).status).toBe(404);
      expect((await as(login).get(`/invoices/${id}/pdf`)).status).toBe(404);
    }
    expect((await as(other.owner).post('/invoices', b.body())).body.error.fields.projectId).toBeTruthy();
    expect((await as(other.owner).get(`/invoices/defaults/${b.projectId}`)).status).toBe(404);
    expect((await as(b.client).post('/invoices', b.body())).status).toBe(403);
    expect((await as(await signedIn(app, request, { tenantId: b.tenantId, role: 'supervisor' })).get('/invoices')).status).toBe(403);
  });

  it('makes a PDF, also for a long invoice', async () => {
    const { id, number } = await b.issued({ lines: Array.from({ length: 50 }, (_, n) => ({ description: `Work item ${n + 1}`, amount: '10' })) });
    const res = await as(b.client).get(`/invoices/${id}/pdf`).buffer(true).parse((r, done) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(res.headers['content-disposition']).toBe(`attachment; filename="${number}.pdf"`);
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
