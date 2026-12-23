// One login for several businesses (A5, FR-USR-02): the invitation with a code, switching, and who may change the login
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, createUser, PASSWORD, signedIn, uniqueEmail } from './helpers.js';

const as = ({ token, ...rest }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { ...rest, get: send('get'), post: send('post'), put: send('put'), patch: send('patch'), del: send('delete') };
};
afterAll(async () => { await pool.end(); });

const codeIn = (res) => res.body.invitation.message.match(/code: (\S+)/)[1];
const invite = (boss, worker, more) => boss.post('/users', { fullName: 'Lee W', email: worker.email, role: 'supervisor', ...more });
async function setUp() {
  const [a, b] = [await createTenant({ businessName: 'Harbour Build Co' }), await createTenant({ businessName: 'Top Roofs' })];
  return {
    a, b, bossA: as(await signedIn(app, request, { tenantId: a })), bossB: as(await signedIn(app, request, { tenantId: b })),
    worker: as(await signedIn(app, request, { tenantId: a, role: 'employee', employeeType: 'tfn' })),
  };
}
async function join({ bossB, worker }) {
  const res = await invite(bossB, worker);
  const [{ id }] = (await worker.get('/auth/workspaces')).body.invitations;
  return worker.post(`/auth/team-invitations/${id}/accept`, { code: codeIn(res).toLowerCase() });
}

describe('One login for several businesses (A5)', () => {
  it('invites a login that exists, and the person joins with the code', async () => {
    const { b, bossB, worker } = await setUp();
    const res = await invite(bossB, worker);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ user: null, waiting: true, invitation: { email: worker.email } });
    expect(JSON.stringify(res.body)).not.toContain('Test employee'); // the real name stays private for now
    expect((await bossB.get('/users')).body.items).toHaveLength(1);
    expect((await bossB.get('/users/invitations')).body.items).toMatchObject([{ fullName: 'Lee W', role: 'supervisor', expired: false }]);
    expect((await worker.get('/notifications')).body.items[0]).toMatchObject({ title: 'Top Roofs wants to add you to their team', link: '/working-with' });
    expect((await worker.post('/auth/switch-workspace', { tenantId: b })).status).toBe(404); // not yet

    const { items, invitations } = (await worker.get('/auth/workspaces')).body;
    expect(items).toMatchObject([{ businessName: 'Harbour Build Co', isCurrent: true }]);
    const accept = (code, who = worker) => who.post(`/auth/team-invitations/${invitations[0].id}/accept`, { code });
    expect((await accept('WRONG-23')).body.error.fields.code).toContain('4 more times');
    expect((await accept(codeIn(res), bossB)).status).toBe(422); // only the invited person
    const joined = await accept(codeIn(res));
    expect(joined.body).toMatchObject({ invitations: [], items: [{ businessName: 'Harbour Build Co', role: 'employee' }, { businessName: 'Top Roofs', role: 'supervisor' }] });
    expect((await bossB.get('/notifications')).body.items[0].title).toBe('Test employee joined your team');
    expect((await bossB.get('/users')).body.items).toHaveLength(2);
    expect((await bossB.get('/users/invitations')).body.items).toHaveLength(0);
  });

  it('switches with the role of that business, and keeps the data of both apart', async () => {
    const all = await setUp();
    await join(all);
    const { a, b, bossA, bossB, worker } = all;
    const { token, user } = (await worker.post('/auth/switch-workspace', { tenantId: b })).body;
    expect(user).toMatchObject({ role: 'supervisor', employeeType: null, tenant: { id: b, businessName: 'Top Roofs' } });
    const there = as({ token });
    const project = (await bossA.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project;
    expect((await there.get(`/projects/${project.id}`)).status).toBe(404);
    expect((await there.get('/incidents')).status).toBe(200); // a supervisor may
    expect((await worker.get('/incidents')).status).toBe(403); // the first token is still the employee
    expect((await there.post('/auth/switch-workspace', { tenantId: await createTenant() })).status).toBe(404);
    // Leaving one business does not touch the other
    await bossB.post(`/users/${worker.userId}/deactivate`);
    expect((await there.get('/auth/me')).status).toBe(401);
    expect((await worker.get('/auth/workspaces')).body.items).toMatchObject([{ tenantId: a }]);
    const login = await request(app).post('/api/v1/auth/login').send({ email: worker.email, password: PASSWORD, category: 'employee' });
    expect(login.body.user.tenant.id).toBe(a);
  });

  it('lets no single business change a shared login, but Buildora can reset the password', async () => {
    const all = await setUp();
    await join(all);
    const { bossA, bossB, worker } = all;
    for (const boss of [bossA, bossB]) {
      expect((await boss.post(`/users/${worker.userId}/reset-password`)).body.error.code).toBe('SHARED_LOGIN');
      expect((await boss.patch(`/users/${worker.userId}`, { fullName: 'Someone Else' })).body.error.code).toBe('SHARED_LOGIN');
    }
    const same = await bossB.patch(`/users/${worker.userId}`, { fullName: 'Test employee', phone: '', role: 'employee', employeeType: 'abn' });
    expect(same.body.user).toMatchObject({ role: 'employee', employeeType: 'abn', sharedLogin: true });
    const { email } = await createUser();
    await query('UPDATE users SET is_platform_admin = true WHERE email = $1', [email]);
    const admin = as({ token: (await request(app).post('/api/v1/auth/admin/login').send({ email, password: PASSWORD })).body.token });
    expect((await bossA.post('/admin/reset-password', { email: worker.email })).status).toBe(403);
    expect((await admin.post('/admin/reset-password', { email })).status).toBe(400); // never another Platform Admin
    expect((await admin.post('/admin/reset-password', { email: worker.email })).body.invitation.message).toContain(worker.email);
    expect((await worker.get('/auth/me')).status).toBe(401);
    await query('UPDATE users SET is_platform_admin = false WHERE email = $1', [email]);
  });

  it('stops after five wrong codes, and a new invitation gives a new code', async () => {
    const { bossB, worker } = await setUp();
    const first = codeIn(await invite(bossB, worker));
    const [{ id }] = (await worker.get('/auth/workspaces')).body.invitations;
    for (let n = 0; n < 5; n += 1) await worker.post(`/auth/team-invitations/${id}/accept`, { code: 'AAAA-AAAA' });
    expect((await worker.post(`/auth/team-invitations/${id}/accept`, { code: first })).body.error.code).toBe('INVITATION_ENDED');
    const second = codeIn(await invite(bossB, worker));
    expect((await worker.post(`/auth/team-invitations/${id}/accept`, { code: first })).status).toBe(400);
    expect((await worker.post(`/auth/team-invitations/${id}/accept`, { code: second })).status).toBe(200);
  });

  it('refuses people who are already here, and an invitation can be declined or cancelled', async () => {
    const { bossA, bossB, worker } = await setUp();
    expect((await invite(bossA, worker)).body.error.fields.email).toBe('This person is already in your staff list');
    const client = (await bossB.post('/clients', { fullName: 'Kim Ng', email: uniqueEmail('kim') })).body.client;
    const both = await invite(bossB, client); // a client may join the team as well
    expect(both.body.waiting).toBe(true);
    const [waiting] = (await bossB.get('/users/invitations')).body.items;
    expect((await bossB.del(`/users/invitations/${waiting.id}`)).status).toBe(204);
    await invite(bossB, worker);
    const [{ id }] = (await worker.get('/auth/workspaces')).body.invitations;
    expect((await worker.post(`/auth/team-invitations/${id}/decline`)).body.invitations).toEqual([]);
    expect((await bossB.get('/notifications')).body.items[0].title).toBe('Lee W said no to your invitation');
    await invite(bossB, worker);
    const [open] = (await bossB.get('/users/invitations')).body.items;
    expect((await bossA.del(`/users/invitations/${open.id}`)).status).toBe(404);
    expect((await bossB.del(`/users/invitations/${open.id}`)).status).toBe(204);
    expect((await worker.get('/auth/workspaces')).body.invitations).toEqual([]);
  });
});
