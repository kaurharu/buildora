// Area and dimensions (1.4), interior and exterior specs (1.5, 1.6), stage templates (1.7)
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
    put: (url, body) => auth(request(app).put(url)).send(body),
    patch: (url, body) => auth(request(app).patch(url)).send(body),
    del: (url) => auth(request(app).delete(url)),
  };
};

async function setUp() {
  const tenantId = await createTenant();
  const owner = await signedIn(app, request, { tenantId });
  const api = as(owner.token);
  const projectId = (await api.post('/api/v1/projects', { name: '3 Fig Tree Ct', startDate: '2026-11-01', targetEndDate: '2027-08-01' })).body.project.id;
  return { tenantId, api, projectId };
}

describe('Specifications (1.4 to 1.6)', () => {
  it('saves area and dimensions, checking the numbers', async () => {
    const { api, projectId } = await setUp();
    const bad = await api.put(`/api/v1/projects/${projectId}/dimensions`, { landAreaM2: -5, bedrooms: 2.5 });
    expect(Object.keys(bad.body.error.fields)).toEqual(expect.arrayContaining(['landAreaM2', 'bedrooms']));
    const ok = await api.put(`/api/v1/projects/${projectId}/dimensions`, { landAreaM2: '612.5', floorAreaM2: 245, storeys: 2, bedrooms: 4, bathrooms: 2, carSpaces: 2, frontageM: '', depthM: null });
    expect(ok.body.dimensions).toEqual({ landAreaM2: 612.5, floorAreaM2: 245, frontageM: null, depthM: null, storeys: 2, bedrooms: 4, bathrooms: 2, carSpaces: 2 });
  });

  it('adds, changes and deletes interior and exterior items; workers and clients only read', async () => {
    const { api, tenantId, projectId } = await setUp();
    await api.post(`/api/v1/projects/${projectId}/spec-items`, { side: 'interior', category: 'Flooring', description: 'Engineered oak 14 mm' });
    const two = await api.post(`/api/v1/projects/${projectId}/spec-items`, { side: 'exterior', category: 'Roof', description: 'Colorbond Monument' });
    expect(two.body.items.map((i) => [i.side, i.category])).toEqual([['exterior', 'Roof'], ['interior', 'Flooring']]);

    const flooring = two.body.items.find((i) => i.category === 'Flooring');
    const changed = await api.patch(`/api/v1/spec-items/${flooring.id}`, { description: 'Engineered oak 21 mm' });
    expect(changed.body.items.find((i) => i.id === flooring.id).description).toBe('Engineered oak 21 mm');

    const client = await signedIn(app, request, { tenantId, role: 'client' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });
    const seen = await as(client.token).get(`/api/v1/projects/${projectId}/specs`);
    expect(seen.body).toMatchObject({ canEdit: false });
    expect(seen.body.items).toHaveLength(2);
    expect((await as(client.token).post(`/api/v1/projects/${projectId}/spec-items`, { side: 'interior', category: 'Paint', description: 'White' })).status).toBe(403);

    expect((await api.del(`/api/v1/spec-items/${flooring.id}`)).body.items).toHaveLength(1);
  });
});

describe('Stage templates (1.7)', () => {
  it('saves a project\'s stages as a template and applies it to another project', async () => {
    const { api, projectId } = await setUp();
    const empty = await api.post('/api/v1/stage-templates', { name: 'Single storey', projectId });
    expect(empty.body.error.code).toBe('NO_STAGES');

    const slab = (await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Slab' })).body.stages[0];
    await api.post(`/api/v1/stages/${slab.id}/jobs`, { title: 'Formwork' });
    await api.post(`/api/v1/stages/${slab.id}/jobs`, { title: 'Pour' });
    await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Frame' });
    const saved = await api.post('/api/v1/stage-templates', { name: 'Single storey', projectId });
    expect(saved.status).toBe(201);
    expect(saved.body.items[0]).toMatchObject({ name: 'Single storey', stages: [{ name: 'Slab', jobs: ['Formwork', 'Pour'] }, { name: 'Frame', jobs: [] }] });
    expect((await api.post('/api/v1/stage-templates', { name: 'single STOREY', projectId })).status).toBe(409);

    const other = (await api.post('/api/v1/projects', { name: '5 Fig Tree Ct', startDate: '2026-11-01', targetEndDate: '2027-08-01' })).body.project.id;
    const applied = await api.post(`/api/v1/projects/${other}/apply-template`, { templateId: saved.body.items[0].id });
    expect(applied.body.stages.map((s) => s.name)).toEqual(['Slab', 'Frame']);
    expect(applied.body.project).toMatchObject({ jobsTotal: 2, progressPct: 0 });
  });

  it('keeps templates private to the business', async () => {
    const a = await setUp();
    await a.api.post(`/api/v1/projects/${a.projectId}/stages`, { name: 'Prep' });
    const saved = await a.api.post('/api/v1/stage-templates', { name: 'Painting', projectId: a.projectId });
    const b = await setUp();
    expect((await b.api.get('/api/v1/stage-templates')).body.items).toHaveLength(0);
    expect((await b.api.post(`/api/v1/projects/${b.projectId}/apply-template`, { templateId: saved.body.items[0].id })).status).toBe(404);
  });
});
