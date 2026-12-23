// Suppliers (A7, E1, E2, E12): private to each business, searchable, archived instead of deleted
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const URL = '/api/v1/suppliers';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
  };
};
const timber = {
  businessName: 'Coastal Timber', contactName: 'Mia Chen', businessType: 'Timber yard', products: 'Pine framing, LVL beams',
  email: 'Orders@CoastalTimber.example', phone: '07 5555 0101', abn: '51 824 753 556', address: '4 Mill Rd, Nerang QLD 4211', notes: '',
};

let tenantId;
let owner;
beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
});
afterAll(async () => {
  await pool.end();
});

describe('Suppliers (A7, E1, E2, E12)', () => {
  it('adds a supplier with clean data and writes the activity log', async () => {
    const res = await as(owner.token).post(URL, timber);
    expect(res.status).toBe(201);
    expect(res.body.supplier).toMatchObject({ businessName: 'Coastal Timber', email: 'orders@coastaltimber.example', abn: '51824753556', notes: null, status: 'active' });
    const log = await as(owner.token).get('/api/v1/audit?type=supplier');
    expect(log.body.items[0].summary).toBe('Added supplier Coastal Timber');
  });

  it('shows a message on each wrong field', async () => {
    const res = await as(owner.token).post(URL, { businessName: ' ', email: 'not-an-email', abn: '51 824 753 557' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['abn', 'businessName', 'email']);
  });

  it('refuses the same name twice in one business, ignoring capitals', async () => {
    const res = await as(owner.token).post(URL, { businessName: 'COASTAL timber', email: 'other@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.fields.businessName).toMatch(/already have a supplier/);
  });

  it('finds a supplier by name, contact or product, and treats % as a normal character', async () => {
    await as(owner.token).post(URL, { businessName: 'Ace Concrete', email: 'ace@example.com' });
    const names = async (q) => (await as(owner.token).get(`${URL}?q=${encodeURIComponent(q)}`)).body.items.map((s) => s.businessName);
    expect(await names('')).toEqual(['Ace Concrete', 'Coastal Timber']);
    expect(await names('lvl')).toEqual(['Coastal Timber']);
    expect(await names('mia')).toEqual(['Coastal Timber']);
    expect(await names('%')).toEqual([]);
  });

  it('edits, archives and restores a supplier', async () => {
    const { supplier } = (await as(owner.token).post(URL, { businessName: 'Bolt Hardware', email: 'bolt@example.com', phone: '1' })).body;
    const edited = await as(owner.token).put(`${URL}/${supplier.id}`, { businessName: 'Bolt & Co', email: 'bolt@example.com' });
    expect(edited.body.supplier).toMatchObject({ businessName: 'Bolt & Co', phone: null });

    expect((await as(owner.token).post(`${URL}/${supplier.id}/archive`)).body.supplier.status).toBe('archived');
    expect((await as(owner.token).post(`${URL}/${supplier.id}/archive`)).status).toBe(200);
    const list = async (query = '') => (await as(owner.token).get(`${URL}${query}`)).body.items.map((s) => s.id);
    expect(await list()).not.toContain(supplier.id);
    expect(await list('?status=archived')).toEqual([supplier.id]);

    await as(owner.token).post(`${URL}/${supplier.id}/restore`);
    expect(await list()).toContain(supplier.id);
    const log = (await as(owner.token).get('/api/v1/audit?type=supplier&q=bolt')).body.items.map((i) => i.summary);
    expect(log).toEqual(['Restored supplier Bolt & Co', 'Archived supplier Bolt & Co', 'Changed supplier Bolt Hardware', 'Added supplier Bolt Hardware']);
  });

  it('keeps each business\'s list private, and lets both have the same supplier', async () => {
    const other = await signedIn(app, request);
    expect((await as(other.token).get(URL)).body.items).toEqual([]);
    const { items } = (await as(owner.token).get(URL)).body;
    expect((await as(other.token).get(`${URL}/${items[0].id}`)).status).toBe(404);
    expect((await as(other.token).put(`${URL}/${items[0].id}`, timber)).status).toBe(404);
    expect((await as(other.token).post(`${URL}/${items[0].id}/archive`)).status).toBe(404);
    expect((await as(other.token).post(URL, timber)).status).toBe(201);
  });

  it('lets the Office Admin edit, a supervisor only look, and nobody else in', async () => {
    const login = (role) => signedIn(app, request, { tenantId, role });
    const [admin, supervisor, worker, client] = await Promise.all(['office_admin', 'supervisor', 'employee', 'client'].map(login));
    expect((await as(admin.token).post(URL, { businessName: 'Tile World', email: 'tile@example.com' })).status).toBe(201);
    await openOrders(tenantId, supervisor.userId);
    expect((await as(supervisor.token).get(URL)).status).toBe(200);
    expect((await as(supervisor.token).post(URL, { businessName: 'Nope', email: 'nope@example.com' })).status).toBe(403);
    expect((await as(worker.token).get(URL)).status).toBe(403);
    expect((await as(client.token).get(URL)).status).toBe(403);
  });
});
