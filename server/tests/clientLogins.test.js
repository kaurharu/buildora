import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TEST_ADMIN } from './globalSetup.js';
import { PASSWORD, createTenant, signedIn, uniqueEmail } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = ({ token }) => {
  const call = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: call('get'), post: call('post'), patch: call('patch'), del: call('delete') };
};
const clientLogin = (body) => request(app).post('/api/v1/auth/client/login').send(body);
const teamLogin = (body) => request(app).post('/api/v1/auth/login').send(body);
const codeIn = (body) => body.invitation.message.match(/Starting password: (\S+)/)[1];
const blank = (body, email) => JSON.stringify(body).replaceAll(codeIn(body), 'CODE').replaceAll(email, 'EMAIL').replace(/"(id|createdAt)":"[^"]+"/g, '');

describe('One login that is a client too', () => {
  it('looks the same to the business, whether the email has a login or not', async () => {
    const boss = as(await signedIn(app, request));
    const worker = await signedIn(app, request, { role: 'employee' });
    const known = await boss.post('/clients', { fullName: 'Nina Kaur', email: worker.email, phone: '0400 1' });
    const newEmail = uniqueEmail('new');
    const fresh = await boss.post('/clients', { fullName: 'Nina Kaur', email: newEmail, phone: '0400 1' });
    expect([known.status, fresh.status]).toEqual([201, 201]);
    expect(blank(known.body, worker.email)).toBe(blank(fresh.body, newEmail));
    const again = await boss.post(`/clients/${known.body.client.id}/reset-password`);
    expect(again.status).toBe(200);
    expect(again.body.client.fullName).toBe('Nina Kaur'); // never the name on the other login
    expect((await boss.post('/clients', { fullName: 'Nina Kaur', email: worker.email })).body.error.fields.email).toBe('This person is already your client');
  });

  it('lets the Platform Admin be a client with the same email and their own password', async () => {
    const boss = as(await signedIn(app, request));
    const made = (await boss.post('/clients', { fullName: 'A Client', email: TEST_ADMIN.email })).body;
    const code = codeIn(made);
    try {
      expect((await clientLogin({ email: TEST_ADMIN.email, password: code })).status).toBe(401); // the business cannot get in with its code
      const first = await clientLogin(TEST_ADMIN);
      expect(first.body.error.code).toBe('CLIENT_CODE_REQUIRED');
      expect((await clientLogin({ ...TEST_ADMIN, code: 'nope' })).body.error.fields.code).toBeTruthy();
      const ok = await clientLogin({ ...TEST_ADMIN, code });
      expect(ok.body.user).toMatchObject({ role: 'client', mustChangePassword: false });
      expect((await as(ok.body).get('/admin/tenants')).status).toBe(403);
      expect((await clientLogin(TEST_ADMIN)).status).toBe(200); // the code is asked once
      expect((await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN)).body.user.role).toBe('platform_admin');
      expect((await teamLogin({ ...TEST_ADMIN, category: 'employer' })).status).toBe(401);
      // The business resets the password: the login keeps its own, and only the connection starts again
      const reset = (await boss.post(`/clients/${made.client.id}/reset-password`)).body;
      expect((await as(ok.body).get('/auth/me')).status).toBe(401);
      expect((await clientLogin({ ...TEST_ADMIN, code: codeIn(reset) })).status).toBe(200);
    } finally {
      await query('DELETE FROM client_profiles WHERE user_id = $1', [made.client.id]);
      await query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [made.client.id]);
    }
  });

  it('refuses every sign-in page of a role the person does not have', async () => {
    const tenantId = await createTenant();
    const people = {};
    for (const role of ['owner', 'office_admin', 'supervisor', 'employee', 'client']) people[role] = await signedIn(app, request, { tenantId, role });
    const pages = { employer: ['owner'], admin: ['office_admin'], employee: ['supervisor', 'employee'] };
    for (const [role, { email }] of Object.entries(people)) {
      for (const [category, roles] of Object.entries(pages)) {
        expect([role, category, (await teamLogin({ email, password: PASSWORD, category })).status]).toEqual([role, category, roles.includes(role) ? 200 : 401]);
      }
      expect([role, (await clientLogin({ email, password: PASSWORD })).status]).toEqual([role, role === 'client' ? 200 : 401]);
    }
  }, 20_000);

  it('keeps the two sides of one person apart in the same business', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const worker = await signedIn(app, request, { tenantId, role: 'supervisor' });
    const made = (await boss.post('/clients', { fullName: 'Client Name', email: worker.email })).body;
    const [home, site] = await Promise.all(['Home', 'Site'].map(async (name) =>
      (await boss.post('/projects', { name: `${name} 1`, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id));
    await boss.post(`/projects/${home}/assignments`, { userId: worker.userId, asClient: true });
    await boss.post(`/projects/${site}/assignments`, { userId: worker.userId, asClient: false });
    // Not connected yet: nothing opens
    const team = as(worker);
    expect((await team.post('/auth/switch-workspace', { tenantId, asClient: true })).status).toBe(404);
    const [invitation] = (await team.get('/auth/workspaces')).body.invitations;
    expect(invitation).toMatchObject({ role: 'client' });
    expect((await team.post(`/auth/team-invitations/${invitation.id}/accept`, { code: 'wrong' })).status).toBe(400);
    const both = (await team.post(`/auth/team-invitations/${invitation.id}/accept`, { code: codeIn(made) })).body;
    expect(both.items.map((i) => [i.role, i.isCurrent])).toEqual([['supervisor', true], ['client', false]]);

    const client = as((await team.post('/auth/switch-workspace', { tenantId, asClient: true })).body);
    const names = async (who) => (await who.get('/projects')).body.items.map((p) => p.name);
    expect(await names(client)).toEqual(['Home 1']);
    expect(await names(team)).toEqual(['Site 1']);
    expect((await client.get(`/projects/${site}`)).status).toBe(404);
    expect((await client.get('/incidents')).status).toBe(403);
    const inbox = async (who) => (await who.get('/notifications')).body.items.map((n) => n.title);
    expect(await inbox(client)).toEqual(['You were added to Home 1']);
    expect(await inbox(team)).toEqual(['You were added to Site 1']);
    // On one project as both, and taken off as the client only
    await boss.post(`/projects/${home}/assignments`, { userId: worker.userId, asClient: false });
    await boss.del(`/projects/${home}/assignments/${worker.userId}?asClient=true`);
    expect(await names(client)).toEqual([]);
    expect((await names(team)).sort()).toEqual(['Home 1', 'Site 1']);
  });

  it('gives a new password only to a login that belongs to this business alone', async () => {
    const boss = as(await signedIn(app, request));
    const other = as(await signedIn(app, request));
    const email = uniqueEmail('kim');
    const made = (await boss.post('/clients', { fullName: 'Kim Ng', email })).body;
    const first = await clientLogin({ email, password: codeIn(made) });
    expect(first.body.user.mustChangePassword).toBe(true);
    const { token } = (await as(first.body).post('/auth/change-password', { newPassword: 'MyOwnPass2027' })).body;
    // Alone: a reset gives a new starting password
    const reset = (await boss.post(`/clients/${made.client.id}/reset-password`)).body;
    expect((await as({ token }).get('/auth/me')).status).toBe(401);
    expect((await clientLogin({ email, password: codeIn(reset) })).status).toBe(200);
    const mine = (await as((await clientLogin({ email, password: codeIn(reset) })).body).post('/auth/change-password', { newPassword: PASSWORD })).status;
    expect(mine).toBe(200);
    // A second business: from now on nobody but the person changes the password
    const second = (await other.post('/clients', { fullName: 'Kim Ng', email })).body;
    expect((await clientLogin({ email, password: PASSWORD, code: codeIn(second) })).status).toBe(200);
    await boss.post(`/clients/${made.client.id}/reset-password`);
    expect((await clientLogin({ email, password: PASSWORD })).status).toBe(200);
  });

  it('stops after five wrong starting passwords', async () => {
    const boss = as(await signedIn(app, request));
    const worker = await signedIn(app, request, { role: 'employee' });
    const code = codeIn((await boss.post('/clients', { fullName: 'Lee W', email: worker.email })).body);
    for (let n = 0; n < 5; n += 1) await clientLogin({ email: worker.email, password: PASSWORD, code: 'wrong' });
    expect((await clientLogin({ email: worker.email, password: PASSWORD, code })).body.error.code).toBe('INVITATION_ENDED');
  });

  it('lets a client join a team, and the Platform Admin give a client a business', async () => {
    const boss = as(await signedIn(app, request));
    const client = await signedIn(app, request, { role: 'client' });
    const invite = (await boss.post('/users', { fullName: 'Lee W', email: client.email, role: 'employee' })).body;
    expect(invite).toMatchObject({ user: null, waiting: true });
    expect(invite.invitation.message).toContain('/client-login');
    const { token } = (await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN)).body;
    const { rows: [trade] } = await query('SELECT id FROM trade_categories LIMIT 1');
    const made = await as({ token }).post('/admin/tenants', { businessName: 'Lee Paints', ownerFullName: 'Lee W', ownerEmail: client.email, tradeIds: [trade.id] });
    expect(made.status).toBe(201);
    expect(made.body.invitation.message).toContain('the password you already use for Buildora');
    expect((await teamLogin({ email: client.email, password: PASSWORD, category: 'employer' })).body.user.role).toBe('owner');
    expect((await clientLogin({ email: client.email, password: PASSWORD })).body.user.role).toBe('client');
  });
});
