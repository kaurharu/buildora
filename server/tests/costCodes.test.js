// Cost codes (1.11, CR-07): private to each business, sorted by code, archived instead of deleted
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TRADES } from '../src/db/seeds/data.js';
import { BUILT_IN } from '../src/modules/costCodes/builtInCodes.js';
import { TEST_ADMIN } from './globalSetup.js';
import { createTenant, signedIn, openOrders, uniqueEmail } from './helpers.js';

const URL = '/api/v1/cost-codes';
const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
  };
};
const labels = (res) => res.body.items.map((c) => `${c.code} ${c.name}`);

let tenantId;
let owner;
beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
});
afterAll(async () => {
  await pool.end();
});

describe('Cost codes (1.11, CR-07)', () => {
  it('keeps the leading zero, tidies the code, and sorts 2 before 10', async () => {
    await as(owner).post(URL, { code: '10', name: 'Plastering' });
    await as(owner).post(URL, { code: 'fr-2', name: 'Extra framing' });
    await as(owner).post(URL, { code: '2', name: 'Slab' });
    const res = await as(owner).post(URL, { code: ' 01 ', name: ' Site works ' });
    expect(res.status).toBe(201);
    expect(labels(res)).toEqual(['01 Site works', '2 Slab', '10 Plastering', 'FR-2 Extra framing']);
    const log = await as(owner).get('/api/v1/audit?type=cost_code');
    expect(log.body.items[0].summary).toBe('Added cost code 01 Site works');
  });

  it('shows a message on each wrong field, and refuses the same code twice', async () => {
    const wrong = await as(owner).post(URL, { code: '0 1', name: '' });
    expect(wrong.status).toBe(400);
    expect(Object.keys(wrong.body.error.fields).sort()).toEqual(['code', 'name']);
    const twice = await as(owner).post(URL, { code: 'FR-2', name: 'Frame again' });
    expect(twice.status).toBe(409);
    expect(twice.body.error.fields.code).toMatch(/already used/);
  });

  it('adds the starter list once, without touching codes that exist', async () => {
    const other = await signedIn(app, request);
    await as(other).post(URL, { code: '03', name: 'Steel frame' });
    const first = await as(other).post(`${URL}/starter`);
    expect(first.status).toBe(201);
    expect(first.body.items).toHaveLength(14);
    expect(labels(first)).toContain('03 Steel frame');
    expect((await as(other).post(`${URL}/starter`)).body.items).toHaveLength(14);
  });

  it('edits, archives and restores a code', async () => {
    const { id } = (await as(owner).get(URL)).body.items[0];
    expect(labels(await as(owner).put(`${URL}/${id}`, { code: '01', name: 'Earthworks' }))).toContain('01 Earthworks');
    const status = async (action) => (await as(owner).post(`${URL}/${id}/${action}`)).body.items.find((c) => c.id === id).status;
    expect(await status('archive')).toBe('archived');
    expect(await status('archive')).toBe('archived');
    expect(await status('restore')).toBe('active');
    const log = (await as(owner).get('/api/v1/audit?type=cost_code&q=earthworks')).body.items.map((i) => i.summary);
    expect(log).toEqual(['Restored cost code 01 Earthworks', 'Archived cost code 01 Earthworks']);
  });

  it('never shows or changes another business\'s codes', async () => {
    const other = await signedIn(app, request);
    expect((await as(other).get(URL)).body.items).toEqual([]);
    const { id } = (await as(owner).get(URL)).body.items[0];
    expect((await as(other).put(`${URL}/${id}`, { code: '01', name: 'Stolen' })).status).toBe(404);
    expect((await as(other).post(`${URL}/${id}/archive`)).status).toBe(404);
  });

  it('lets the Office Admin edit, a supervisor only look, and nobody else in', async () => {
    const [admin, supervisor, worker, client] = await Promise.all(
      ['office_admin', 'supervisor', 'employee', 'client'].map((role) => signedIn(app, request, { tenantId, role })));
    expect((await as(admin).post(URL, { code: '20', name: 'Cleaning' })).status).toBe(201);
    expect((await as(supervisor).get(URL)).status).toBe(403); // only with orders
    await openOrders(tenantId, supervisor.userId);
    expect((await as(supervisor).get(URL)).status).toBe(200);
    expect((await as(supervisor).post(URL, { code: '21', name: 'Nope' })).status).toBe(403);
    expect((await as(supervisor).post(`${URL}/starter`)).status).toBe(403);
    expect((await as(worker).get(URL)).status).toBe(403);
    expect((await as(client).get(URL)).status).toBe(403);
  });
});

describe('Built-in cost codes for each trade', () => {
  const tradeIds = async (...names) => (await query('SELECT id FROM trade_categories WHERE name = ANY($1)', [names])).rows.map((r) => r.id);

  it('has a list for every trade, and no code or name the database would refuse', () => {
    expect(BUILT_IN.map((b) => b.trade)).toEqual(TRADES);
    const all = BUILT_IN.flatMap((b) => b.codes);
    expect(new Set(all.map((c) => c.code)).size).toBe(all.length);
    for (const c of all) {
      expect(c.code).toMatch(/^[0-9A-Z][0-9A-Z.-]{0,9}$/);
      expect(c.name.length).toBeGreaterThan(1);
      expect(c.name.length).toBeLessThanOrEqual(60);
    }
  });

  it('gives a new business the codes of its trades, and more when it adds a trade', async () => {
    const admin = (await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN)).body;
    const made = await as(admin).post('/api/v1/admin/tenants', { businessName: 'Bright Painting', ownerFullName: 'Lee Park', ownerEmail: uniqueEmail('lee'), tradeIds: await tradeIds('Painter') });
    expect(made.status).toBe(201);
    const boss = as(await signedIn(app, request, { tenantId: made.body.tenant.id }));
    const start = (await boss.get(URL)).body.items;
    expect(start).toHaveLength(7);
    expect(start[0]).toMatchObject({ code: 'PAI-01', name: 'Preparation', status: 'active' });

    // Changed and archived codes stay as the business left them
    await boss.put(`${URL}/${start[0].id}`, { code: 'PAI-01', name: 'Sanding' });
    await boss.post(`${URL}/${start[1].id}/archive`);
    expect((await boss.put('/api/v1/settings/trades', { tradeIds: await tradeIds('Painter', 'Renderer') })).status).toBe(200);
    const now = (await boss.post(`${URL}/built-in`, { trade: 'Painter' })).body.items;
    expect(now).toHaveLength(13);
    expect(now.find((c) => c.code === 'PAI-01').name).toBe('Sanding');
    expect(now.find((c) => c.code === 'PAI-02').status).toBe('archived');
    expect((await boss.get('/api/v1/audit?type=cost_code')).body.items[0].summary).toBe('Added 6 built-in cost codes for Renderer');
    // Taking a trade away keeps its codes, because budgets may use them
    await boss.put('/api/v1/settings/trades', { tradeIds: await tradeIds('Painter') });
    expect((await boss.get(URL)).body.items).toHaveLength(13);
  });

  it('shows the own trades first, gives a trade without a list the general codes, and refuses unknown ones', async () => {
    const boss = await signedIn(app, request);
    const name = `Thatcher ${uniqueEmail().slice(5, 13)}`;
    const { rows: [trade] } = await query('INSERT INTO trade_categories (name, sort_order) VALUES ($1, 950) RETURNING id', [name]);
    await query('INSERT INTO tenant_trades (tenant_id, trade_category_id) VALUES ($1, $2)', [boss.tenantId, trade.id]);
    const { items } = (await as(boss).get(`${URL}/built-in`)).body;
    expect(items[0]).toMatchObject({ trade: name, isMyTrade: true });
    expect(items).toHaveLength(33);
    expect(labels(await as(boss).post(`${URL}/starter`))[0]).toBe('GEN-01 Labour');
    expect((await as(boss).post(`${URL}/built-in`, { trade: 'Astronaut' })).status).toBe(400);
    const supervisor = await signedIn(app, request, { tenantId: boss.tenantId, role: 'supervisor' });
    await openOrders(boss.tenantId, supervisor.userId);
    expect((await as(supervisor).post(`${URL}/built-in`, { trade: 'Painter' })).status).toBe(403);
    await query(`UPDATE trade_categories SET status = 'archived' WHERE id = $1`, [trade.id]);
  });
});
