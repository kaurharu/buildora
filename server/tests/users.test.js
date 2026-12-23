import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn, uniqueEmail } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = (token) => ({
  get: (url) => request(app).get(url).set('Authorization', `Bearer ${token}`),
  post: (url, body) => request(app).post(url).set('Authorization', `Bearer ${token}`).send(body),
  patch: (url, body) => request(app).patch(url).set('Authorization', `Bearer ${token}`).send(body),
});

const tempFrom = (invitation) => invitation.message.match(/Starting password: (\S+)/)[1];

describe('Staff logins (FR-USR-01 to 06)', () => {
  it('lets the owner create an Office Admin, with an invitation from the business', async () => {
    const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
    const owner = await signedIn(app, request, { tenantId });
    const email = uniqueEmail('oa');
    const res = await as(owner.token).post('/api/v1/users', { fullName: 'Priya Shah', email, role: 'office_admin' });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ fullName: 'Priya Shah', role: 'office_admin', status: 'active', awaitingFirstLogin: true });
    expect(res.body.invitation.message).toContain('Harbour Build Co has added you to Buildora');
    expect(res.body.invitation.message).toContain('Sign in as: Admin');

    const login = await request(app).post('/api/v1/auth/login').send({ email, password: tempFrom(res.body.invitation), category: 'admin' });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('office_admin');
  });

  it('lets the Office Admin create supervisors and employees, but not Office Admins', async () => {
    const tenantId = await createTenant();
    const oa = await signedIn(app, request, { tenantId, role: 'office_admin' });
    const sup = await as(oa.token).post('/api/v1/users', { fullName: 'Sam Lee', email: uniqueEmail('sup'), role: 'supervisor' });
    expect(sup.status).toBe(201);
    const emp = await as(oa.token).post('/api/v1/users', { fullName: 'Jordan Mills', email: uniqueEmail('emp'), role: 'employee', employeeType: 'abn' });
    expect(emp.body.user).toMatchObject({ role: 'employee', employeeType: 'abn' });
    const another = await as(oa.token).post('/api/v1/users', { fullName: 'No Way', email: uniqueEmail('x'), role: 'office_admin' });
    expect(another.status).toBe(403);
  });

  it('defaults employees to TFN and refuses a duplicate email', async () => {
    const owner = await signedIn(app, request);
    const email = uniqueEmail('emp');
    const first = await as(owner.token).post('/api/v1/users', { fullName: 'Kim Ng', email, role: 'employee' });
    expect(first.body.user.employeeType).toBe('tfn');
    const dup = await as(owner.token).post('/api/v1/users', { fullName: 'Kim Ng', email, role: 'employee' });
    expect(dup.status).toBe(409);
  });

  it('searches and filters the staff list', async () => {
    const owner = await signedIn(app, request);
    await as(owner.token).post('/api/v1/users', { fullName: 'Zara Quill', email: uniqueEmail('z'), role: 'supervisor' });
    await as(owner.token).post('/api/v1/users', { fullName: 'Ben Ito', email: uniqueEmail('b'), role: 'employee' });
    const search = await as(owner.token).get('/api/v1/users?q=zara');
    expect(search.body.items.map((u) => u.fullName)).toEqual(['Zara Quill']);
    const employees = await as(owner.token).get('/api/v1/users?role=employee');
    expect(employees.body.items.map((u) => u.fullName)).toEqual(['Ben Ito']);
  });

  it("never shows another business's staff", async () => {
    const a = await signedIn(app, request);
    const b = await signedIn(app, request);
    const created = await as(a.token).post('/api/v1/users', { fullName: 'Private Person', email: uniqueEmail('p'), role: 'employee' });
    const peek = await as(b.token).get(`/api/v1/users/${created.body.user.id}`);
    expect(peek.status).toBe(404);
    const list = await as(b.token).get('/api/v1/users');
    expect(list.body.items.find((u) => u.id === created.body.user.id)).toBeUndefined();
  });

  it('deactivates and reactivates a login; a deactivated login cannot sign in', async () => {
    const owner = await signedIn(app, request);
    const email = uniqueEmail('emp');
    const created = await as(owner.token).post('/api/v1/users', { fullName: 'Leo Park', email, role: 'employee' });
    const id = created.body.user.id;

    const off = await as(owner.token).post(`/api/v1/users/${id}/deactivate`);
    expect(off.body.user.status).toBe('deactivated');
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: tempFrom(created.body.invitation), category: 'employee' });
    expect(login.status).toBe(403);

    const on = await as(owner.token).post(`/api/v1/users/${id}/reactivate`);
    expect(on.body.user.status).toBe('active');
  });

  it('stops the Office Admin from deactivating another Office Admin', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const oa = await signedIn(app, request, { tenantId, role: 'office_admin' });
    const other = await as(owner.token).post('/api/v1/users', { fullName: 'Other Admin', email: uniqueEmail('oa'), role: 'office_admin' });
    const res = await as(oa.token).post(`/api/v1/users/${other.body.user.id}/deactivate`);
    expect(res.status).toBe(403);
  });

  it('always keeps one active owner (FR-USR-05)', async () => {
    const owner = await signedIn(app, request);
    const demote = await as(owner.token).patch(`/api/v1/users/${owner.userId}`, { role: 'office_admin' });
    expect(demote.status).toBe(422);
    expect(demote.body.error.code).toBe('LAST_OWNER');
    const self = await as(owner.token).post(`/api/v1/users/${owner.userId}/deactivate`);
    expect(self.status).toBe(422);
  });

  it('lets only the owner change a role', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const oa = await signedIn(app, request, { tenantId, role: 'office_admin' });
    const emp = await as(owner.token).post('/api/v1/users', { fullName: 'Ana Ruiz', email: uniqueEmail('e'), role: 'employee' });
    const byOa = await as(oa.token).patch(`/api/v1/users/${emp.body.user.id}`, { role: 'supervisor' });
    expect(byOa.status).toBe(403);
    const byOwner = await as(owner.token).patch(`/api/v1/users/${emp.body.user.id}`, { role: 'supervisor', phone: '0400 111 222' });
    expect(byOwner.body.user).toMatchObject({ role: 'supervisor', employeeType: null, phone: '0400 111 222' });
  });

  it('resets a password and shares a new invitation', async () => {
    const owner = await signedIn(app, request);
    const email = uniqueEmail('emp');
    const created = await as(owner.token).post('/api/v1/users', { fullName: 'Mia Cole', email, role: 'employee' });
    const reset = await as(owner.token).post(`/api/v1/users/${created.body.user.id}/reset-password`);
    expect(reset.status).toBe(200);
    const login = await request(app).post('/api/v1/auth/login').send({ email, password: tempFrom(reset.body.invitation), category: 'employee' });
    expect(login.status).toBe(200);
  });

  it('refuses staff screens to supervisors, employees and clients', async () => {
    for (const role of ['supervisor', 'employee', 'client']) {
      const who = await signedIn(app, request, { role });
      expect((await as(who.token).get('/api/v1/users')).status).toBe(403);
      expect((await as(who.token).get('/api/v1/clients')).status).toBe(403);
    }
  });
});

describe('Clients (FR-CLI-01)', () => {
  it('creates a client profile and login; the client signs in as Client', async () => {
    const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
    const oa = await signedIn(app, request, { tenantId, role: 'office_admin' });
    const email = uniqueEmail('client');
    const res = await as(oa.token).post('/api/v1/clients', {
      fullName: 'Nina Kaur', email, phone: '0400 222 333', postalAddress: 'PO Box 1, Sample QLD 4000',
    });
    expect(res.status).toBe(201);
    expect(res.body.client).toMatchObject({ fullName: 'Nina Kaur', postalAddress: 'PO Box 1, Sample QLD 4000', portalAccess: 'not_linked', projects: [] });
    expect(res.body.invitation.message).toContain('where you can follow the progress of your project');
    expect(res.body.invitation.message).toContain('/client-login');
    expect(res.body.invitation.message).not.toContain('Sign in as');

    const login = await request(app).post('/api/v1/auth/client/login').send({ email, password: tempFrom(res.body.invitation) });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('client');
  });

  it('lists, edits and keeps clients out of the staff list', async () => {
    const owner = await signedIn(app, request);
    const created = await as(owner.token).post('/api/v1/clients', { fullName: 'Tom Hale', email: uniqueEmail('c') });
    const id = created.body.client.id;
    const edited = await as(owner.token).patch(`/api/v1/clients/${id}`, { notes: 'Prefers calls after 4 pm' });
    expect(edited.body.client.notes).toBe('Prefers calls after 4 pm');
    expect((await as(owner.token).get('/api/v1/clients')).body.items).toHaveLength(1);
    expect((await as(owner.token).get('/api/v1/users')).body.items.find((u) => u.id === id)).toBeUndefined();
  });
});
