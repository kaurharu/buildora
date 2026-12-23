// Contractor directory and my subcontractors (5.1, CT-06, CT-09)
import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
  };
};
// The directory shows every business in the database, so each run searches for its own tag
const tag = randomUUID().slice(0, 8);
const ids = {};
let tradeId;
let tenantId;
let owner;

async function contractor(name, { status, suburb = null, state = null, trade = false } = {}) {
  const id = await createTenant({ businessName: `${name} ${tag}`, status });
  await query('UPDATE tenants SET suburb = $2, state = $3 WHERE id = $1', [id, suburb, state]);
  if (trade) await query('INSERT INTO tenant_trades (tenant_id, trade_category_id) VALUES ($1, $2)', [id, tradeId]);
  return id;
}

beforeAll(async () => {
  tradeId = (await query('INSERT INTO trade_categories (name, sort_order) VALUES ($1, 900) RETURNING id', [`Wall design ${tag}`])).rows[0].id;
  tenantId = await contractor('My Building', { trade: true });
  ids.paint = await contractor('Bright Painting', { suburb: 'Nerang', state: 'QLD', trade: true });
  ids.tiles = await contractor('Ace Tiling', { suburb: 'Bondi', state: 'NSW' });
  ids.suspended = await contractor('Closed Shop', { status: 'suspended', trade: true });
  ids.pending = await contractor('New Shop', { status: 'pending', trade: true });
  owner = as((await signedIn(app, request, { tenantId })).token);
});
afterAll(async () => {
  await query(`UPDATE trade_categories SET status = 'archived' WHERE id = $1`, [tradeId]);
  await pool.end();
});

describe('Contractor directory (CT-06)', () => {
  const find = async (extra = '') => (await owner.get(`/contractors?q=${tag}${extra}`)).body.items;

  it('lists the other active contractors, with the public profile only', async () => {
    const items = await find();
    expect(items.map((c) => c.id)).toEqual([ids.tiles, ids.paint]);
    expect(items[1]).toEqual({ id: ids.paint, businessName: `Bright Painting ${tag}`, trades: [`Wall design ${tag}`], suburb: 'Nerang', state: 'QLD', rating: null, ratingCount: 0, listStatus: null });
  });

  it('filters by trade, and counts the contractors in each trade', async () => {
    expect((await find(`&trade=${tradeId}`)).map((c) => c.id)).toEqual([ids.paint]);
    const { items } = (await owner.get('/contractors/trades')).body;
    expect(items.find((t) => t.id === tradeId)).toEqual({ id: tradeId, name: `Wall design ${tag}`, count: 1 });
  });

  it('shows the suburb and state from the Business tab', async () => {
    const painter = as((await signedIn(app, request, { tenantId: ids.paint })).token);
    const details = { businessName: `Bright Painting ${tag}`, businessAddress: '9 Secret St', suburb: 'Southport', state: 'QLD' };
    expect((await painter.put('/me/business', { ...details, state: 'XYZ' })).body.error.fields.state).toBe('Choose a state');
    expect((await painter.put('/me/business', details)).body.business).toMatchObject({ suburb: 'Southport', state: 'QLD' });
    const found = (await owner.get('/contractors?q=southport')).body.items.find((c) => c.id === ids.paint);
    expect(found.suburb).toBe('Southport');
    expect(JSON.stringify(found)).not.toContain('Secret');
  });
});

describe('My subcontractors (5.1, CT-09)', () => {
  const list = async (status = 'active', who = owner) => (await who.get(`/subcontractors?status=${status}`)).body.items.map((s) => s.id);

  it('adds one from the directory, and a second tap changes nothing', async () => {
    const res = await owner.post('/subcontractors', { contractorId: ids.paint });
    expect(res.status).toBe(201);
    expect(res.body.subcontractor).toMatchObject({ id: ids.paint, status: 'active', accountStatus: 'active', notes: null });
    expect((await owner.post('/subcontractors', { contractorId: ids.paint })).status).toBe(201);
    expect(await list()).toEqual([ids.paint]);
    const log = (await owner.get('/audit?type=subcontractor')).body.items;
    expect(log.map((e) => e.summary)).toEqual([`Added subcontractor Bright Painting ${tag}`]);
    expect((await owner.get(`/contractors?q=${tag}`)).body.items.find((c) => c.id === ids.paint).listStatus).toBe('active');
  });

  it('refuses itself, a contractor that is not active, and one that does not exist', async () => {
    for (const contractorId of [tenantId, ids.suspended, ids.pending, randomUUID()]) {
      expect((await owner.post('/subcontractors', { contractorId })).status).toBe(404);
    }
  });

  it('expires with a reason, blocks adding again, and un-expires', async () => {
    const gone = await owner.post(`/subcontractors/${ids.paint}/expire`, { reason: 'Dispute about the invoice' });
    expect(gone.body.subcontractor).toMatchObject({ status: 'expired', expiredReason: 'Dispute about the invoice' });
    expect(await list()).toEqual([]);
    expect(await list('expired')).toEqual([ids.paint]);
    expect((await owner.post('/subcontractors', { contractorId: ids.paint })).body.error.code).toBe('SUBCONTRACTOR_EXPIRED');

    // The other business keeps working normally, and is still in the directory
    expect((await query('SELECT status FROM tenants WHERE id = $1', [ids.paint])).rows[0].status).toBe('active');
    expect((await owner.get(`/contractors?q=${tag}`)).body.items.find((c) => c.id === ids.paint).listStatus).toBe('expired');

    const back = await owner.post(`/subcontractors/${ids.paint}/unexpire`);
    expect(back.body.subcontractor).toMatchObject({ status: 'active', expiredReason: null });
    expect(await list()).toEqual([ids.paint]);
  });

  it('keeps the list and the notes private to the business', async () => {
    await owner.put(`/subcontractors/${ids.paint}/notes`, { notes: 'Good with ceilings' });
    expect((await owner.get(`/subcontractors/${ids.paint}`)).body.subcontractor.notes).toBe('Good with ceilings');

    const other = as((await signedIn(app, request, { tenantId: ids.tiles })).token);
    expect(await list('active', other)).toEqual([]);
    expect((await other.get(`/subcontractors/${ids.paint}`)).status).toBe(404);
    expect((await other.post(`/subcontractors/${ids.paint}/expire`, {})).status).toBe(404);
    expect((await other.put(`/subcontractors/${ids.paint}/notes`, { notes: 'x' })).status).toBe(404);
  });

  it('is open to the Office Admin and to nobody else', async () => {
    const login = async (role) => as((await signedIn(app, request, { tenantId, role })).token);
    expect((await (await login('office_admin')).get('/subcontractors')).status).toBe(200);
    for (const role of ['supervisor', 'employee', 'client']) {
      const who = await login(role);
      expect((await who.get('/subcontractors')).status).toBe(403);
      expect((await who.get('/contractors')).status).toBe(403);
    }
  });
});
