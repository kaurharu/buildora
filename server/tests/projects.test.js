import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
    del: (url) => auth(request(app).delete(url)),
  };
};

const PROJECT = {
  name: '12 Wattle St',
  street: '12 Wattle Street',
  suburb: 'Paddington',
  state: 'QLD',
  postcode: '4064',
  propertyType: 'house',
  startDate: '2026-11-01',
  targetEndDate: '2027-06-30',
  notes: 'Gate code 1234',
};

// A business with an owner, one project, 2 stages and 4 jobs
async function setUp() {
  const tenantId = await createTenant();
  const owner = await signedIn(app, request, { tenantId });
  const api = as(owner.token);
  const created = await api.post('/api/v1/projects', PROJECT);
  const projectId = created.body.project.id;
  await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Site preparation' });
  const withStages = await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Slab' });
  const [s1, s2] = withStages.body.stages;
  await api.post(`/api/v1/stages/${s1.id}/jobs`, { title: 'Site survey' });
  await api.post(`/api/v1/stages/${s1.id}/jobs`, { title: 'Clear the block' });
  await api.post(`/api/v1/stages/${s2.id}/jobs`, { title: 'Formwork' });
  const full = await api.post(`/api/v1/stages/${s2.id}/jobs`, { title: 'Pour the slab' });
  return { tenantId, owner, api, projectId, detail: full.body };
}

describe('Projects (FR-PRJ-01 to 08)', () => {
  it('lets the owner create a project and see it in the register', async () => {
    const { api, projectId } = await setUp();
    const list = await api.get('/api/v1/projects');
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: projectId, name: '12 Wattle St', state: 'QLD', jobsTotal: 4, progressPct: 0 });
    expect(list.body.items[0].health.color).toMatch(/green|yellow|red/);
  });

  it('rejects a target end date before the start date', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const res = await as(owner.token).post('/api/v1/projects', { ...PROJECT, targetEndDate: '2026-10-01' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.targetEndDate).toBeTruthy();
  });

  it('only changes the fields that are sent', async () => {
    const { api, projectId } = await setUp();
    const res = await api.patch(`/api/v1/projects/${projectId}`, { name: '12 Wattle Street build' });
    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ name: '12 Wattle Street build', suburb: 'Paddington', notes: 'Gate code 1234' });
  });

  it('keeps each business separate: another business gets "not found" (DS-01)', async () => {
    const { projectId, detail } = await setUp();
    const other = await signedIn(app, request, { tenantId: await createTenant() });
    const api = as(other.token);
    expect((await api.get(`/api/v1/projects/${projectId}`)).status).toBe(404);
    expect((await api.get('/api/v1/projects')).body.items).toHaveLength(0);
    expect((await api.put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`)).status).toBe(404);
  });

  it('allows delete only while no job is ticked (FR-PRJ-08)', async () => {
    const { api, projectId, detail } = await setUp();
    await api.put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`);
    const blocked = await api.del(`/api/v1/projects/${projectId}`);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('HAS_TICKED_JOBS');

    await api.del(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`);
    expect((await api.del(`/api/v1/projects/${projectId}`)).status).toBe(204);
    expect((await api.get(`/api/v1/projects/${projectId}`)).status).toBe(404);
  });
});

describe('Project map location', () => {
  it('saves a map pin and needs both latitude and longitude', async () => {
    const { api, projectId } = await setUp();
    const half = await api.patch(`/api/v1/projects/${projectId}`, { latitude: -27.4598 });
    expect(half.status).toBe(400);
    const res = await api.patch(`/api/v1/projects/${projectId}`, { latitude: -27.4598, longitude: 152.9988 });
    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ latitude: -27.4598, longitude: 152.9988, name: '12 Wattle St' });
    const cleared = await api.patch(`/api/v1/projects/${projectId}`, { latitude: null, longitude: null });
    expect(cleared.body.project.latitude).toBeNull();
  });
});

describe('Progress (AC-C2-1, AC-C2-2)', () => {
  it('recalculates stage and project % when a job is ticked and unticked', async () => {
    const { api, detail } = await setUp();
    const job = detail.stages[0].jobs[0];

    const ticked = await api.put(`/api/v1/jobs/${job.id}/done`);
    expect(ticked.status).toBe(200);
    expect(ticked.body.project).toMatchObject({ jobsDone: 1, jobsTotal: 4, progressPct: 25, status: 'in_progress' });
    expect(ticked.body.stages[0]).toMatchObject({ jobsDone: 1, progressPct: 50 });
    expect(ticked.body.stages[0].jobs[0]).toMatchObject({ isDone: true });
    expect(ticked.body.stages[0].jobs[0].doneBy).toBeTruthy();

    // Ticking twice changes nothing
    const again = await api.put(`/api/v1/jobs/${job.id}/done`);
    expect(again.body.project.progressPct).toBe(25);

    const unticked = await api.del(`/api/v1/jobs/${job.id}/done`);
    expect(unticked.body.project).toMatchObject({ jobsDone: 0, progressPct: 0 });
    expect(unticked.body.stages[0].jobs[0].isDone).toBe(false);
  });

  it('marks a whole stage complete in one go, and renames it', async () => {
    const { api, projectId, detail, tenantId } = await setUp();
    const [first] = detail.stages;
    const done = await api.put(`/api/v1/stages/${first.id}/done`);
    expect(done.status).toBe(200);
    expect(done.body.project).toMatchObject({ jobsDone: 2, progressPct: 50 });
    expect(done.body.stages[0]).toMatchObject({ progressPct: 100, jobsDone: 2 });
    expect((await api.put(`/api/v1/stages/${first.id}/done`)).body.project.jobsDone).toBe(2);
    expect((await api.patch(`/api/v1/stages/${first.id}`, { name: 'Site works' })).body.stages[0].name).toBe('Site works');
    const other = as((await signedIn(app, request, { tenantId, role: 'supervisor' })).token);
    expect((await other.put(`/api/v1/stages/${first.id}/done`)).status).toBeGreaterThanOrEqual(403);
    expect((await api.get(`/api/v1/projects/${projectId}`)).body.project.jobsDone).toBe(2);
  });

  it('recounts when a job or stage is deleted', async () => {
    const { api, detail } = await setUp();
    await api.put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`);
    const res = await api.del(`/api/v1/stages/${detail.stages[1].id}`);
    expect(res.body.stages).toHaveLength(1);
    expect(res.body.project).toMatchObject({ jobsTotal: 2, jobsDone: 1, progressPct: 50 });
  });

  it('reorders stages', async () => {
    const { api, projectId, detail } = await setUp();
    const ids = detail.stages.map((s) => s.id).reverse();
    const res = await api.put(`/api/v1/projects/${projectId}/stages/order`, { ids });
    expect(res.status).toBe(200);
    expect(res.body.stages.map((s) => s.name)).toEqual(['Slab', 'Site preparation']);
  });
});

describe('Who can see and change a project (DS-02, DS-03)', () => {
  it('lets an assigned supervisor tick jobs, but not an unassigned one', async () => {
    const { tenantId, api, projectId, detail } = await setUp();
    const assigned = await signedIn(app, request, { tenantId, role: 'supervisor' });
    const other = await signedIn(app, request, { tenantId, role: 'supervisor' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: assigned.userId });

    const jobId = detail.stages[0].jobs[0].id;
    expect((await as(assigned.token).put(`/api/v1/jobs/${jobId}/done`)).status).toBe(200);
    expect((await as(other.token).put(`/api/v1/jobs/${jobId}/done`)).status).toBe(404);
    expect((await as(other.token).get('/api/v1/projects')).body.items).toHaveLength(0);

    const mySites = await as(assigned.token).get('/api/v1/dashboard');
    expect(mySites.body.projects).toHaveLength(1);
    expect(mySites.body.projects[0].openJobs).toBe(3);
  });

  it('gives an assigned employee a read-only view', async () => {
    const { tenantId, api, projectId, detail } = await setUp();
    const worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: worker.userId });
    const view = await as(worker.token).get(`/api/v1/projects/${projectId}`);
    expect(view.status).toBe(200);
    expect(view.body.permissions.canEdit).toBe(false);
    expect((await as(worker.token).put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`)).status).toBe(403);
  });

  it('shows the client progress only: no notes, no staff contact details (FR-CLI-04)', async () => {
    const { tenantId, api, projectId, detail } = await setUp();
    const supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
    const client = await signedIn(app, request, { tenantId, role: 'client' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: supervisor.userId });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });
    await api.put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`);

    const view = await as(client.token).get(`/api/v1/projects/${projectId}`);
    expect(view.status).toBe(200);
    expect(view.body.project.progressPct).toBe(25);
    expect(view.body.project.notes).toBeUndefined();
    expect(view.body.team).toEqual([{ fullName: expect.any(String), roleOnProject: 'supervisor' }]);
    expect(view.body.stages[0].jobs[0].doneBy).toBeUndefined();
    expect((await as(client.token).put(`/api/v1/jobs/${detail.stages[0].jobs[1].id}/done`)).status).toBe(403);
  });

  it('adds a client to a project that was created without one, and takes them off again (FR-CLI-02)', async () => {
    const { tenantId, api, projectId } = await setUp();
    const client = await signedIn(app, request, { tenantId, role: 'client' });
    const url = `/api/v1/projects/${projectId}`;
    expect((await as(client.token).get(url)).status).toBe(404);
    // An Office Admin who may open Projects can do it too, also without the Clients area
    const admin = as((await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['projects'] })).token);
    expect((await admin.get('/api/v1/clients')).body.items.map((c) => c.id)).toEqual([client.userId]);
    const added = await admin.post(`${url}/assignments`, { userId: client.userId, asClient: true });
    expect(added.status).toBe(200);
    expect(added.body.project.clientNames).toBe('Test client');
    expect((await as(client.token).get(url)).status).toBe(200);
    expect((await api.get(`/api/v1/clients/${client.userId}`)).body.client.projects).toMatchObject([{ id: projectId, access: 'active' }]);

    const removed = await admin.del(`${url}/assignments/${client.userId}?asClient=true`);
    expect(removed.body.project.clientNames).toBeNull();
    expect((await as(client.token).get(url)).status).toBe(404);
  });

  it('lets only the owner close a project; the client keeps a read-only archived view (FR-CLI-03)', async () => {
    const { tenantId, api, projectId, detail } = await setUp();
    const officeAdmin = await signedIn(app, request, { tenantId, role: 'office_admin' });
    const client = await signedIn(app, request, { tenantId, role: 'client' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });

    expect((await as(officeAdmin.token).post(`/api/v1/projects/${projectId}/close`)).status).toBe(403);
    const closed = await api.post(`/api/v1/projects/${projectId}/close`);
    expect(closed.status).toBe(200);
    expect(closed.body.project.status).toBe('closed');

    const ticked = await api.put(`/api/v1/jobs/${detail.stages[0].jobs[0].id}/done`);
    expect(ticked.status).toBe(422);
    expect(ticked.body.error.code).toBe('PROJECT_CLOSED');

    const dash = await as(client.token).get('/api/v1/dashboard');
    expect(dash.body.projects).toHaveLength(0);
    expect(dash.body.closedProjects).toHaveLength(1);
  });
});

describe('Owner dashboard (FR-DSH-01)', () => {
  it('counts projects by health and lists Late first', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const api = as(owner.token);
    // Ended last year with no progress: Late
    const late = await api.post('/api/v1/projects', { ...PROJECT, name: 'Old job', startDate: '2025-01-01', targetEndDate: '2025-06-30' });
    const lateProject = late.body.project.id;
    const stage = await api.post(`/api/v1/projects/${lateProject}/stages`, { name: 'Frame' });
    await api.post(`/api/v1/stages/${stage.body.stages[0].id}/jobs`, { title: 'Wall frames' });
    // Starts next year: too early, Watch
    await api.post('/api/v1/projects', { ...PROJECT, name: 'Future job', startDate: '2030-01-01', targetEndDate: '2030-06-30' });

    const res = await api.get('/api/v1/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ red: 1, yellow: 1, green: 0 });
    expect(res.body.projects.map((p) => p.name)).toEqual(['Old job', 'Future job']);
  });
});
