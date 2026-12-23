// Settings of a business, plans and the platform audit
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TEST_ADMIN } from './globalSetup.js';
import { createTenant, signedIn } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (req) => req.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    put: (url, body) => auth(request(app).put(V1 + url)).send(body),
  };
};
const inDays = (n) => query(`SELECT ((now() AT TIME ZONE 'Australia/Brisbane')::date + $1::int)::text AS d`, [n]).then((r) => r.rows[0].d);
let admin;
let tenantId;
let owner;
let office;

beforeAll(async () => {
  admin = as((await request(app).post(`${V1}/auth/admin/login`).send(TEST_ADMIN)).body.token);
  tenantId = await createTenant({ businessName: 'Settings Builders' });
  owner = as((await signedIn(app, request, { tenantId })).token);
  office = as((await signedIn(app, request, { tenantId, role: 'office_admin' })).token);
});
afterAll(() => pool.end());

describe('Settings', () => {
  it('is for the owner and the Office Admin, and only the owner sees the plan', async () => {
    const mine = (await owner.get('/settings')).body;
    expect(mine).toMatchObject({ business: { businessName: 'Settings Builders' }, health: { greenGap: 5, yellowGap: 15 }, plan: null });
    expect((await office.get('/settings')).body).not.toHaveProperty('plan');
    const supervisor = as((await signedIn(app, request, { tenantId, role: 'supervisor' })).token);
    expect((await supervisor.get('/settings')).status).toBe(403);
  });

  it('changes the trades, but only to trades from the list', async () => {
    const { trades } = (await owner.get('/settings')).body;
    const pick = trades.slice(0, 2).map((t) => t.id);
    const saved = await owner.put('/settings/trades', { tradeIds: pick });
    expect(saved.body.trades.filter((t) => t.chosen).map((t) => t.id)).toEqual(pick);
    const one = await owner.put('/settings/trades', { tradeIds: [pick[1]] });
    expect(one.body.trades.filter((t) => t.chosen).map((t) => t.id)).toEqual([pick[1]]);
    expect((await owner.put('/settings/trades', { tradeIds: [] })).status).toBe(400);
    expect((await owner.put('/settings/trades', { tradeIds: [tenantId] })).body.error.fields.tradeIds).toBe('Choose trades from the list');
  });

  it('uses the project colours of this business only', async () => {
    const other = await signedIn(app, request);
    const project = async (tid) => (await query(
      `INSERT INTO projects (tenant_id, name, start_date, target_end_date, status, jobs_total, created_by)
       VALUES ($1, 'Colour test', $2, $3, 'in_progress', 4, (SELECT user_id FROM memberships WHERE tenant_id = $1 LIMIT 1)) RETURNING id`, [tid, await inDays(-10), await inDays(40)])).rows[0].id;
    const otherTenant = (await query('SELECT tenant_id FROM memberships WHERE user_id = $1', [other.userId])).rows[0].tenant_id;
    const [mine, theirs] = [await project(tenantId), await project(otherTenant)];
    const health = async (api, id) => (await api.get(`/projects/${id}`)).body.project.health;
    const start = await health(owner, mine);
    expect((await owner.put('/settings/health', { greenGap: '20', yellowGap: '20' })).body.error.fields.yellowGap).toBe('Use a higher number than for green');
    expect((await owner.put('/settings/health', { greenGap: '20', yellowGap: '40' })).body.health).toEqual({ greenGap: 20, yellowGap: 40 });
    const wide = await health(owner, mine);
    expect(await health(as(other.token), theirs)).toEqual(start);
    expect([start.color, wide.color]).toEqual(['red', 'green']);
    const log = (await owner.get('/audit?type=tenant')).body.items;
    expect(log[0]).toMatchObject({ summary: 'Changed when a project turns yellow and red', before: { greenGap: 5 }, after: { greenGap: 20 } });
  });
});

describe('Plans and the platform audit', () => {
  it('sets the plan of a contractor and shows when the payment is overdue', async () => {
    const name = `Small team ${tenantId.slice(0, 6)}`;
    const added = await admin.post('/admin/plans', { name, monthPrice: '49.50' });
    expect(added.status).toBe(201);
    const plan = added.body.items.find((p) => p.name === name);
    expect(plan).toMatchObject({ monthPrice: '49.50', status: 'active', tenantCount: 0 });
    expect((await admin.post('/admin/plans', { name: name.toUpperCase(), monthPrice: '10' })).status).toBe(409);

    const url = `/admin/tenants/${tenantId}/plan`;
    expect((await admin.put(url, { planId: plan.id, paidUntil: '' })).body.tenant.plan.payment).toBe('not_paid');
    expect((await admin.put(url, { planId: plan.id, paidUntil: await inDays(0) })).body.tenant.plan.payment).toBe('paid');
    expect((await admin.put(url, { planId: plan.id, paidUntil: await inDays(-1) })).body.tenant.plan.payment).toBe('overdue');
    expect((await owner.get('/settings')).body.plan).toMatchObject({ name, payment: 'overdue' }); // nothing is blocked

    await admin.put(`/admin/plans/${plan.id}`, { name, monthPrice: '49.50', status: 'archived' });
    expect((await admin.put(url, { planId: plan.id, paidUntil: '' })).status).toBe(200); // they keep it
    const other = await createTenant();
    expect((await admin.put(`/admin/tenants/${other}/plan`, { planId: plan.id })).body.error.code).toBe('PLAN_ARCHIVED');
    expect((await admin.put(url, { planId: '', paidUntil: await inDays(5) })).body.tenant.plan).toBeNull();
    expect((await owner.get('/admin/plans')).status).toBe(403);
  });

  it('logs what the Platform Admin does, and owners do not see it', async () => {
    await admin.post(`/admin/tenants/${tenantId}/suspend`, { reason: 'Test of the log' });
    await admin.post(`/admin/tenants/${tenantId}/reactivate`);
    const { items } = (await admin.get('/admin/audit?type=tenant&q=settings builders')).body;
    expect(items.slice(0, 2).map((i) => i.summary)).toEqual(['Reactivated Settings Builders', 'Suspended Settings Builders']);
    expect(items[1].after.reason).toBe('Test of the log');
    expect((await owner.get('/audit?q=suspended')).body.items).toEqual([]);
    expect((await admin.get('/admin/audit?q=project turns yellow')).body.items).toEqual([]); // private to the business
    expect((await owner.get('/admin/audit')).status).toBe(403);
  });
});
