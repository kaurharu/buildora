// K3: every change to projects, stages, jobs, staff and clients is logged; only the owner reads the log
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn, uniqueEmail } from './helpers.js';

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
  };
};

describe('Audit log (K3)', () => {
  it('records project, stage and job changes with who did them, newest first', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const api = as(owner.token);
    const projectId = (await api.post('/api/v1/projects', { name: 'Lot 9', startDate: '2026-11-01', targetEndDate: '2027-03-01' })).body.project.id;
    await api.patch(`/api/v1/projects/${projectId}`, { name: 'Lot 9 Ridge Rd' });
    const stageId = (await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Slab' })).body.stages[0].id;
    const jobId = (await api.post(`/api/v1/stages/${stageId}/jobs`, { title: 'Pour' })).body.stages[0].jobs[0].id;
    await api.put(`/api/v1/jobs/${jobId}/done`);
    await api.put(`/api/v1/jobs/${jobId}/done`); // already done: no second line

    const log = await api.get('/api/v1/audit');
    expect(log.status).toBe(200);
    expect(log.body.items.map((i) => i.summary)).toEqual([
      'Ticked job Pour', 'Added job Pour to stage Slab', 'Added stage Slab to Lot 9 Ridge Rd', 'Changed project Lot 9', 'Created project Lot 9',
    ]);
    expect(log.body.items[3]).toMatchObject({ action: 'update', before: { name: 'Lot 9' }, after: { name: 'Lot 9 Ridge Rd' }, actorName: 'Test owner' });
    expect((await api.get('/api/v1/audit?type=job')).body.items).toHaveLength(2);
    expect((await api.get('/api/v1/audit?q=slab')).body.items).toHaveLength(2);
  });

  it('records staff changes, keeps businesses apart, and is for the owner only', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const api = as(owner.token);
    const created = await api.post('/api/v1/users', { fullName: 'Sam Lee', email: uniqueEmail('sam'), role: 'supervisor' });
    expect(created.status).toBe(201);
    await api.post(`/api/v1/users/${created.body.user.id}/deactivate`);
    const summaries = (await api.get('/api/v1/audit')).body.items.map((i) => i.summary);
    expect(summaries).toEqual(['Deactivated Sam Lee', 'Added Sam Lee as supervisor']);

    const other = await signedIn(app, request, {});
    expect((await as(other.token).get('/api/v1/audit')).body.items).toHaveLength(0);
    const officeAdmin = await signedIn(app, request, { tenantId, role: 'office_admin' });
    expect((await as(officeAdmin.token).get('/api/v1/audit')).status).toBe(403);
  });
});
