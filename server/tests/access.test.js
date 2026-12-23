// What the employer lets an Office Admin or a supervisor open
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { ADMIN_AREAS, ruleFor, SUPERVISOR_AREAS } from '../src/lib/access.js';
import { officeIds } from '../src/lib/notify.js';
import { createTenant, PASSWORD, signedIn, uniqueEmail } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = ({ token, userId }) => {
  const call = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { userId, get: call('get'), post: call('post'), put: call('put'), patch: call('patch'), del: call('delete') };
};
const newProject = async (boss, name) => (await boss.post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;

describe('Areas of an Office Admin', () => {
  it('starts with nothing, opens what is ticked at once, and closes it again', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const email = uniqueEmail('oa');
    const made = (await boss.post('/users', { fullName: 'Priya Shah', email, role: 'office_admin', temporaryPassword: PASSWORD })).body;
    expect(made.user.areas).toEqual([]);
    const first = (await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD, category: 'admin' })).body;
    const { token } = (await as(first).post('/auth/change-password', { newPassword: 'MyNewPass2027' })).body;
    const admin = as({ token });
    const open = ['/calendar', '/reports/projects', '/projects', '/quotes', '/variations', '/diary', '/clients', '/users', '/compliance', '/employees', '/roster', '/timesheets', '/leave',
      '/pay-runs', '/expense-claims', '/notices', '/messages', '/suppliers', '/materials', '/orders', '/mail-connections', '/subcontractors', '/enquiries', '/jobs-for-others', '/whs-records',
      '/assets', '/hires', '/cost-codes', '/invoices', '/marketing', '/settings'];
    for (const url of open) expect([url, (await admin.get(url)).body.error?.code]).toEqual([url, 'NO_ACCESS']);
    expect((await admin.get('/Clients/')).status).toBe(403); // no way around it with another spelling
    expect((await admin.get('/dashboard')).body.projects).toEqual([]);
    expect((await admin.get('/auth/me')).body.user.permissions).toEqual([]);

    const saved = await boss.put(`/users/${made.user.id}/access`, { areas: ['clients', 'made-up', 'quotes'] });
    expect(saved.body.user.areas).toEqual(['quotes', 'clients']);
    expect((await admin.get('/auth/me')).body.user.permissions).toEqual(['quotes', 'clients']);
    expect((await admin.get('/clients')).status).toBe(200);
    expect((await admin.get('/quotes')).status).toBe(200);
    expect((await admin.get('/invoices')).status).toBe(403);
    expect((await admin.get('/cost-codes')).status).toBe(200); // a quote needs them
    expect((await admin.post('/cost-codes', { code: '99', name: 'No' })).status).toBe(403);

    await boss.put(`/users/${made.user.id}/access`, { areas: [] });
    expect((await admin.get('/clients')).status).toBe(403);

    // Everything ticked: every screen opens, but never what is the owner's
    await boss.put(`/users/${made.user.id}/access`, { areas: ADMIN_AREAS });
    for (const url of open) expect([url, (await admin.get(url)).status]).toEqual([url, 200]);
    for (const url of ['/audit', '/export']) expect((await admin.get(url)).status).toBe(403);
    expect((await admin.put(`/users/${made.user.id}/access`, { areas: ADMIN_AREAS })).status).toBe(403);
  }, 30_000);

  it('separates looking at a project from its stages, documents and team', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const project = await newProject(boss, 'Site A');
    const stages = as(await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['stages'] }));
    const read = (await stages.get(`/projects/${project}`)).body;
    expect(read.permissions).toMatchObject({ canEdit: true, canManage: false, canDelete: false, seesDocuments: false, seesPhotos: true });
    expect((await stages.post(`/projects/${project}/stages`, { name: 'Slab' })).status).toBe(201);
    expect((await stages.patch(`/projects/${project}`, { name: 'No' })).status).toBe(403);
    expect((await stages.get(`/projects/${project}/files?kind=document`)).status).toBe(403);
    expect((await stages.get(`/projects/${project}/budget`)).status).toBe(403);
    const papers = as(await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['documents'] }));
    expect((await papers.get(`/projects/${project}/files?kind=document`)).status).toBe(200);
    expect((await papers.post(`/projects/${project}/stages`, { name: 'No' })).status).toBe(403);
    expect((await papers.post(`/projects/${project}/files`, { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 9, kind: 'photo' })).status).toBe(403);
  });

  it('shows only open areas in search and the calendar, and tells only the admins who may open it', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    await boss.post('/clients', { fullName: 'Zelda Client', email: uniqueEmail('z') });
    await boss.post('/users', { fullName: 'Zelda Staff', email: uniqueEmail('z'), role: 'employee' });
    await newProject(boss, 'Zelda House');
    const admin = as(await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['clients', 'calendar'] }));
    const found = (await admin.get('/search?q=zelda')).body;
    expect(found).toMatchObject({ projects: [], people: [{ fullName: 'Zelda Client' }], files: [] });
    await query(`INSERT INTO pay_runs (tenant_id, run_number, first_day, weeks, pay_on, created_by) VALUES ($1, 1, '2027-01-04', 1, '2027-01-12', $2)`, [tenantId, boss.userId]);
    const titles = async (who) => (await who.get('/calendar?month=2027-01')).body.items.map((i) => i.title);
    expect(await titles(boss)).toEqual(['Zelda House starts', 'Payday']);
    expect(await titles(admin)).toEqual(['Zelda House starts']);
    expect(await officeIds({ query }, tenantId, 'clients')).toHaveLength(2);
    expect(await officeIds({ query }, tenantId, 'payroll')).toEqual([boss.userId]);
  });
});

describe('Areas of a supervisor', () => {
  it('opens orders for each project only when the owner ticks it', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const site = as(await signedIn(app, request, { tenantId, role: 'supervisor' }));
    const [a, b] = [await newProject(boss, 'Site A'), await newProject(boss, 'Site B')];
    for (const id of [a, b]) await boss.post(`/projects/${id}/assignments`, { userId: site.userId });
    for (const url of ['/orders', '/suppliers', '/materials', '/mail-connections', '/cost-codes']) expect([url, (await site.get(url)).status]).toEqual([url, 403]);
    const team = (await boss.put(`/projects/${a}/assignments/${site.userId}/orders`, { allowed: true })).body.team;
    expect(team[0].canSeeOrders).toBe(true);
    expect((await site.get('/auth/me')).body.user.orderProjectIds).toEqual([a]);
    expect((await site.get('/orders')).status).toBe(200);
    expect((await site.get(`/projects/${a}`)).body.team[0]).not.toHaveProperty('canSeeOrders');

    const supplier = (await boss.post('/suppliers', { businessName: 'Timber Co', email: 'timber@example.com' })).body.supplier.id;
    for (const id of [a, b]) {
      await query(`INSERT INTO orders (tenant_id, created_by, order_number, supplier_id, project_id, deliver_on, time_of_day) VALUES ($1, $2, $3, $4, $5, '2027-02-01', 'any')`,
        [tenantId, boss.userId, id === a ? 901 : 902, supplier, id]);
    }
    expect((await site.get('/orders')).body.items.map((o) => o.projectName)).toEqual(['Site A']);

    const user = (await boss.put(`/users/${site.userId}/access`, { areas: ['stages'], orderProjectIds: [b] })).body.user;
    expect(user.projects.map((p) => [p.name, p.canSeeOrders])).toEqual([['Site A', false], ['Site B', true]]);
    expect((await site.get('/orders')).body.items.map((o) => o.projectName)).toEqual(['Site B']);
    expect((await site.put(`/projects/${a}/assignments/${site.userId}/orders`, { allowed: true })).status).toBe(403);
    // Taken off the site: the orders close with it
    await boss.del(`/projects/${b}/assignments/${site.userId}`);
    expect((await site.get('/orders')).status).toBe(403);
  });

  it('closes a site screen that is not ticked, and keeps what every worker needs', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const site = as(await signedIn(app, request, { tenantId, role: 'supervisor', areas: ['stages'] }));
    const project = await newProject(boss, 'Site A');
    await boss.post(`/projects/${project}/assignments`, { userId: site.userId });
    for (const url of ['/diary', '/incidents', '/toolbox-talks', '/equipment', '/time-entries/crew']) expect([url, (await site.get(url)).status]).toEqual([url, 403]);
    for (const url of ['/time-entries/mine', '/timesheets/mine', '/leave/mine', '/payslips', '/swms/mine', '/inductions', '/notices', '/projects']) expect([url, (await site.get(url)).status]).toEqual([url, 200]);
    expect((await site.get(`/projects/${project}`)).body.permissions).toMatchObject({ canEdit: true, seesPhotos: false, seesDocuments: false });
    await boss.put(`/users/${site.userId}/access`, { areas: ['photos'] });
    expect((await site.post(`/projects/${project}/stages`, { name: 'No' })).status).toBe(403);
    // A new role starts with the ticks of that role
    expect((await boss.patch(`/users/${site.userId}`, { role: 'office_admin' })).body.user.areas).toEqual([]);
    expect((await boss.patch(`/users/${site.userId}`, { role: 'supervisor' })).body.user.areas).toEqual(SUPERVISOR_AREAS);
    expect((await boss.patch(`/users/${site.userId}`, { role: 'employee' })).body.user.areas).toBeNull();
    expect((await boss.put(`/users/${site.userId}/access`, { areas: [] })).status).toBe(422);
  });
});

it('knows an area for every address of the API', () => {
  const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const appText = fs.readFileSync(path.join(src, 'app.js'), 'utf8');
  const files = new Map();
  for (const [, names, file] of appText.matchAll(/import (.+?) from '\.\/(modules\/[^']+)';/g)) {
    const [main] = names.split('{')[0].split(',').map((n) => n.trim());
    if (main) files.set(main, [file, null]);
    for (const n of (names.match(/\{(.+)\}/)?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean)) files.set(n, [file, n]);
  }
  const ownersOnly = /^\/(admin|audit|export|client-quotes)\b/; // refused for an Office Admin and a supervisor by their role already
  let count = 0;
  for (const [, mount, name] of appText.matchAll(/v1\.use\('([^']+)', (\w+)\)/g)) {
    const [file, exported] = files.get(name);
    const text = fs.readFileSync(path.join(src, file), 'utf8');
    const router = exported ? '\\w+' : '\\w+';
    for (const [, variable, route] of text.matchAll(new RegExp(`(${router})\\.(?:get|post|put|patch|delete)\\('(/[^']*)'`, 'g'))) {
      if (exported && variable !== exported && variable !== 'router') continue;
      const url = `${mount}${route}`.replace(/:\w+/g, 'x');
      if (ownersOnly.test(url)) continue;
      expect([url, ruleFor(url) !== null]).toEqual([url, true]);
      count += 1;
    }
  }
  expect(count).toBeGreaterThan(250);
});
