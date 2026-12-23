// Inviting a business as a subcontractor (CT-07, CT-08, FR-PLT-06, FR-PLT-09)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn, uniqueEmail } from './helpers.js';
import { TEST_ADMIN } from './globalSetup.js';

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
  };
};
const login = (email, password) => request(app).post('/api/v1/auth/login').send({ email, password, category: 'employer' });
const passwordIn = (invitation) => invitation.message.match(/Starting password: (\S+)/)[1];

let admin;
let tenantId;
let owner;
let ownerEmail;
let tradeId;
const business = (extra = {}) => ({ businessName: 'Top Roofs', tradeIds: [tradeId], ownerFullName: 'Sam Lee', ownerEmail: uniqueEmail('sam'), ownerPhone: '0400 111 222', ...extra });

beforeAll(async () => {
  admin = as((await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN)).body.token);
  tradeId = (await query(`SELECT id FROM trade_categories WHERE name = 'Roofer'`)).rows[0].id;
  tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  const me = await signedIn(app, request, { tenantId });
  owner = as(me.token);
  ownerEmail = me.email;
});
afterAll(async () => {
  await pool.end();
});

describe('Permission to invite (FR-PLT-09)', () => {
  it('is off until the Platform Admin switches it on', async () => {
    expect((await owner.get('/subcontractors')).body.mayInvite).toBe(false);
    const refused = await owner.post('/subcontractors/invite', business());
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe('INVITES_OFF');

    expect((await owner.put(`/admin/tenants/${tenantId}/invite-permission`, { allowed: true })).status).toBe(403);
    const res = await admin.put(`/admin/tenants/${tenantId}/invite-permission`, { allowed: true });
    expect(res.body.tenant.mayInviteSubs).toBe(true);
    expect((await owner.get('/subcontractors')).body.mayInvite).toBe(true);
  });
});

describe('Inviting a new business (CT-07)', () => {
  it('creates a contractor that can sign in only after it is activated', async () => {
    const input = business();
    const res = await owner.post('/subcontractors/invite', input);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ alreadyOnBuildora: false, subcontractor: { businessName: 'Top Roofs', status: 'active', accountStatus: 'pending', trades: ['Roofer'] } });
    expect(res.body.invitation.message).toContain('Harbour Build Co has invited Top Roofs to Buildora as a contractor');
    const { id } = res.body.subcontractor;
    const password = passwordIn(res.body.invitation);

    const early = await login(input.ownerEmail, password);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('TENANT_PENDING');

    // The Platform Admin sees who invited it. By now the starting password has run out.
    const pending = (await admin.get('/admin/tenants?status=pending')).body.items.find((t) => t.id === id);
    expect(pending.invitedBy).toEqual({ id: tenantId, businessName: 'Harbour Build Co' });
    await query(`UPDATE users SET temp_password_expires_at = now() - interval '1 day' WHERE email = $1`, [input.ownerEmail]);
    expect((await admin.post(`/admin/tenants/${id}/activate`)).body.tenant.status).toBe('active');

    const signIn = await login(input.ownerEmail, password);
    expect(signIn.status).toBe(200);
    expect(signIn.body.user).toMatchObject({ role: 'owner', tenant: { businessName: 'Top Roofs' } });

    const told = (await owner.get('/notifications')).body.items[0];
    expect(told).toMatchObject({ kind: 'subcontractor', title: 'Top Roofs is now active on Buildora', link: `/subcontractors/${id}` });
    expect((await owner.get('/audit?type=subcontractor')).body.items[0].summary).toBe('Invited subcontractor Top Roofs');
  });

  it('checks the form, and saves nothing when a trade is wrong', async () => {
    const empty = await owner.post('/subcontractors/invite', {});
    expect(Object.keys(empty.body.error.fields).sort()).toEqual(['businessName', 'ownerEmail', 'ownerFullName', 'tradeIds']);
    const input = business({ tradeIds: ['00000000-0000-4000-8000-000000000000'] });
    expect((await owner.post('/subcontractors/invite', input)).body.error.fields.tradeIds).toBeDefined();
    expect((await query('SELECT 1 FROM users WHERE email = $1', [input.ownerEmail])).rowCount).toBe(0);
  });
});

describe('A business that is already on Buildora (CT-08)', () => {
  it('joins the list, with no second account and no new password', async () => {
    const id = await createTenant({ businessName: 'Bright Painting' });
    const painter = await signedIn(app, request, { tenantId: id });
    const res = await owner.post('/subcontractors/invite', business({ ownerEmail: painter.email.toUpperCase() }));
    expect(res.body).toMatchObject({ alreadyOnBuildora: true, invitation: null, subcontractor: { id, businessName: 'Bright Painting', accountStatus: 'active' } });
    expect((await query('SELECT 1 FROM memberships WHERE user_id = $1', [painter.userId])).rowCount).toBe(1);
    expect((await owner.post('/subcontractors/invite', business({ ownerEmail: painter.email }))).status).toBe(201);

    await owner.post(`/subcontractors/${id}/expire`, {});
    expect((await owner.post('/subcontractors/invite', business({ ownerEmail: painter.email }))).body.error.code).toBe('SUBCONTRACTOR_EXPIRED');
  });

  it('refuses my own email, a suspended business, and a worker\'s email', async () => {
    const code = async (email) => (await owner.post('/subcontractors/invite', business({ ownerEmail: email }))).body.error;
    expect((await code(ownerEmail)).code).toBe('OWN_BUSINESS');
    const worker = await signedIn(app, request, { role: 'employee' });
    expect(await code(worker.email)).toMatchObject({ code: 'EMAIL_IN_USE', fields: { ownerEmail: 'This email already has a Buildora login' } });
    const closed = await signedIn(app, request);
    await admin.post(`/admin/tenants/${closed.tenantId}/suspend`, { reason: 'Plan not paid' });
    expect((await code(closed.email)).code).toBe('CONTRACTOR_NOT_ACTIVE');
  });
});
