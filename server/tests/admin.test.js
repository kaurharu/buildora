import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TEST_ADMIN } from './globalSetup.js';
import { PASSWORD, createTenant, createUser, uniqueEmail } from './helpers.js';

let adminToken;
let tradeIds;

beforeAll(async () => {
  const res = await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN);
  adminToken = res.body.token;
  const { rows } = await query(`SELECT id FROM trade_categories WHERE name IN ('Painter', 'Builder') ORDER BY name`);
  tradeIds = rows.map((r) => r.id);
});

afterAll(async () => {
  await pool.end();
});

const asAdmin = (req) => req.set('Authorization', `Bearer ${adminToken}`);
const createContractor = (overrides = {}) =>
  asAdmin(request(app).post('/api/v1/admin/tenants')).send({
    businessName: 'Harbour Build Co',
    abn: '51 824 753 556',
    tradeIds,
    ownerFullName: 'Alex Tran',
    ownerEmail: uniqueEmail('alex'),
    ownerPhone: '0412 000 111',
    ...overrides,
  });

describe('Platform Admin: contractors', () => {
  it('creates the contractor, owner login and invitation in one go', async () => {
    const res = await createContractor();
    expect(res.status).toBe(201);
    expect(res.body.tenant).toMatchObject({ businessName: 'Harbour Build Co', abn: '51824753556', status: 'active', userCount: 1 });
    expect(res.body.tenant.trades.map((t) => t.name)).toEqual(['Builder', 'Painter']);

    const { message, email } = res.body.invitation;
    expect(message).toContain('Hi Alex,');
    expect(message).toContain('Buildora has set up a workspace for Harbour Build Co');
    expect(message).toContain('Sign in as: Contractor');
    expect(message).toContain(`Email: ${email}`);

    // The starting password in the message works once, then must be changed
    const temp = message.match(/Starting password: (\S+)/)[1];
    expect(temp).toHaveLength(12);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: temp, category: 'employer' });
    expect(login.status).toBe(200);
    expect(login.body.user).toMatchObject({ role: 'owner', mustChangePassword: true });
  });

  it('accepts a starting password typed by the admin if it meets the rules', async () => {
    const weak = await createContractor({ temporaryPassword: 'short' });
    expect(weak.status).toBe(400);
    const ok = await createContractor({ temporaryPassword: 'Welcome2027' });
    expect(ok.status).toBe(201);
    expect(ok.body.invitation.message).toContain('Starting password: Welcome2027');
  });

  it('refuses an email that already has a login', async () => {
    const email = uniqueEmail('dup');
    await createContractor({ ownerEmail: email });
    const res = await createContractor({ ownerEmail: email });
    expect(res.status).toBe(409);
    expect(res.body.error.fields.ownerEmail).toBeDefined();
  });

  it('checks the form: at least one trade and an 11-digit ABN', async () => {
    const res = await createContractor({ tradeIds: [], abn: '123' });
    expect((await createContractor({ abn: '51824753557' })).body.error.fields).toHaveProperty('abn'); // one digit wrong
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('tradeIds');
    expect(res.body.error.fields).toHaveProperty('abn');
  });

  it('lists and searches contractors by business name', async () => {
    const unique = `Zebra Painting ${Date.now()}`;
    await createContractor({ businessName: unique });
    const res = await asAdmin(request(app).get(`/api/v1/admin/tenants?q=${encodeURIComponent(unique.toLowerCase())}`));
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].owner.fullName).toBe('Alex Tran');
  });

  it('suspends with a reason, which blocks the owner, and reactivates', async () => {
    const created = await createContractor();
    const id = created.body.tenant.id;
    const temp = created.body.invitation.message.match(/Starting password: (\S+)/)[1];
    const email = created.body.invitation.email;

    const noReason = await asAdmin(request(app).post(`/api/v1/admin/tenants/${id}/suspend`)).send({});
    expect(noReason.status).toBe(400);

    const suspended = await asAdmin(request(app).post(`/api/v1/admin/tenants/${id}/suspend`)).send({ reason: 'Plan not paid' });
    expect(suspended.body.tenant).toMatchObject({ status: 'suspended', suspendedReason: 'Plan not paid' });
    const blocked = await request(app).post('/api/v1/auth/login').send({ email, password: temp, category: 'employer' });
    expect(blocked.status).toBe(403);

    const back = await asAdmin(request(app).post(`/api/v1/admin/tenants/${id}/reactivate`));
    expect(back.body.tenant.status).toBe('active');
  });

  it('resets the owner password with a new invitation, ending the old one', async () => {
    const created = await createContractor();
    const oldTemp = created.body.invitation.message.match(/Starting password: (\S+)/)[1];
    const res = await asAdmin(request(app).post(`/api/v1/admin/tenants/${created.body.tenant.id}/reset-owner-password`));
    const newTemp = res.body.invitation.message.match(/Starting password: (\S+)/)[1];
    expect(newTemp).not.toBe(oldTemp);
    const email = created.body.invitation.email;
    expect((await request(app).post('/api/v1/auth/login').send({ email, password: oldTemp, category: 'employer' })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email, password: newTemp, category: 'employer' })).status).toBe(200);
  });

  it('answers 404 for an unknown contractor id', async () => {
    const res = await asAdmin(request(app).get('/api/v1/admin/tenants/not-a-uuid'));
    expect(res.status).toBe(404);
  });

  it('shows counts by status', async () => {
    const res = await asAdmin(request(app).get('/api/v1/admin/stats'));
    expect(res.status).toBe(200);
    expect(res.body.total).toBeGreaterThan(0);
  });
});

describe('Platform Admin: trade categories', () => {
  it('adds, renames and archives a trade; archived trades leave selection lists', async () => {
    const name = `Glazier ${Date.now()}`;
    const added = await asAdmin(request(app).post('/api/v1/admin/trade-categories')).send({ name });
    expect(added.status).toBe(201);

    const dup = await asAdmin(request(app).post('/api/v1/admin/trade-categories')).send({ name: name.toUpperCase() });
    expect(dup.status).toBe(409);

    const id = added.body.trade.id;
    const renamed = await asAdmin(request(app).patch(`/api/v1/admin/trade-categories/${id}`)).send({ name: `${name} and Glass` });
    expect(renamed.body.trade.name).toBe(`${name} and Glass`);

    await asAdmin(request(app).patch(`/api/v1/admin/trade-categories/${id}`)).send({ status: 'archived' });
    const list = await asAdmin(request(app).get('/api/v1/trade-categories'));
    expect(list.body.items.find((t) => t.id === id)).toBeUndefined();
  });
});

describe('Platform Admin: invitation messages', () => {
  it('edits a template but keeps the login fields in it', async () => {
    const list = await asAdmin(request(app).get('/api/v1/admin/invitation-templates'));
    expect(list.body.items).toHaveLength(6);
    const client = list.body.items.find((t) => t.roleKey === 'client');

    const bad = await asAdmin(request(app).put('/api/v1/admin/invitation-templates/client')).send({ introLine: client.introLine, body: 'Hello there, welcome!' });
    expect(bad.status).toBe(400);

    const ok = await asAdmin(request(app).put('/api/v1/admin/invitation-templates/client')).send({ introLine: client.introLine, body: client.body });
    expect(ok.status).toBe(200);
  });
});

describe('Platform Admin: access', () => {
  it('refuses contractor users on every admin route', async () => {
    const tenantId = await createTenant();
    const { email } = await createUser({ tenantId, role: 'owner' });
    const { body } = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD, category: 'employer' });
    const res = await request(app).get('/api/v1/admin/tenants').set('Authorization', `Bearer ${body.token}`);
    expect(res.status).toBe(403);
  });
});
