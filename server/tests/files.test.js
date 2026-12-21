// Project photos and documents: upload in three calls, scope and client sharing (SRS 7.1, C6, CR-04)
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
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
    del: (url) => auth(request(app).delete(url)),
  };
};

const JPEG = { fileName: 'slab.jpg', mimeType: 'image/jpeg', sizeBytes: 1234 };

async function setUp() {
  const tenantId = await createTenant();
  const owner = await signedIn(app, request, { tenantId });
  const api = as(owner.token);
  const created = await api.post('/api/v1/projects', { name: '7 Banksia Rd', startDate: '2026-11-01', targetEndDate: '2027-06-30' });
  const projectId = created.body.project.id;
  const staged = await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Slab' });
  return { tenantId, owner, api, projectId, stageId: staged.body.stages[0].id };
}

// Runs the three upload calls the way the app will
async function uploadPhoto(api, projectId, extra = {}) {
  const start = await api.post(`/api/v1/projects/${projectId}/files`, { ...JPEG, ...extra });
  expect(start.status).toBe(201);
  const path = start.body.upload.url.replace('memory://upload/', '');
  await simulateBrowserUpload(path, Buffer.alloc(JPEG.sizeBytes), 'image/jpeg');
  const done = await api.post(`/api/v1/files/${start.body.file.id}/confirm`);
  expect(done.status).toBe(200);
  return done.body.file;
}

async function addToProject(api, tenantId, projectId, role) {
  const person = await signedIn(app, request, { tenantId, role });
  await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: person.userId });
  return { ...person, api: as(person.token) };
}

describe('Project photos (CR-04, C6)', () => {
  it('uploads in three calls: pending, stored, then ready with a signed link', async () => {
    const { api, projectId, stageId } = await setUp();
    const start = await api.post(`/api/v1/projects/${projectId}/files`, { ...JPEG, stageId, caption: 'Slab poured' });
    expect(start.body.file).toMatchObject({ status: 'pending', stageName: 'Slab', caption: 'Slab poured' });
    expect(start.body.upload.url).toContain(`/project/${projectId}/`);

    // Confirm before the file arrives is refused
    const early = await api.post(`/api/v1/files/${start.body.file.id}/confirm`);
    expect(early.status).toBe(422);
    expect(early.body.error.code).toBe('UPLOAD_MISSING');

    const path = start.body.upload.url.replace('memory://upload/', '');
    await simulateBrowserUpload(path, Buffer.alloc(1234), 'image/jpeg');
    const done = await api.post(`/api/v1/files/${start.body.file.id}/confirm`);
    expect(done.body.file).toMatchObject({ status: 'ready', sizeBytes: 1234 });
    expect(done.body.file.url).toContain('expires=600');

    const list = await api.get(`/api/v1/projects/${projectId}/files?kind=photo`);
    expect(list.body.items).toHaveLength(1);
  });

  it('refuses wrong types, mismatched names, oversize files and stages of other projects', async () => {
    const { api, projectId } = await setUp();
    const other = await setUp();
    const url = `/api/v1/projects/${projectId}/files`;
    expect((await api.post(url, { ...JPEG, mimeType: 'text/plain' })).status).toBe(400);
    expect((await api.post(url, { ...JPEG, fileName: 'virus.exe' })).body.error.fields.fileName).toMatch(/does not match/);
    expect((await api.post(url, { ...JPEG, sizeBytes: 11 * 1024 * 1024 })).body.error.fields.sizeBytes).toMatch(/10 MB/);
    expect((await api.post(url, { ...JPEG, stageId: other.stageId })).status).toBe(400);
  });

  it('lets an assigned supervisor and employee add photos, but not documents', async () => {
    const { api, tenantId, projectId } = await setUp();
    const supervisor = await addToProject(api, tenantId, projectId, 'supervisor');
    const employee = await addToProject(api, tenantId, projectId, 'employee');
    await uploadPhoto(supervisor.api, projectId);
    await uploadPhoto(employee.api, projectId);
    const doc = await employee.api.post(`/api/v1/projects/${projectId}/files`, { fileName: 'plan.pdf', mimeType: 'application/pdf', sizeBytes: 99, kind: 'document' });
    expect(doc.status).toBe(403);
    expect((await api.get(`/api/v1/projects/${projectId}/files`)).body.items).toHaveLength(2);
  });

  it('keeps photos inside the business and away from unassigned staff', async () => {
    const { api, tenantId, projectId } = await setUp();
    await uploadPhoto(api, projectId);
    const stranger = await signedIn(app, request, {});
    expect((await as(stranger.token).get(`/api/v1/projects/${projectId}/files`)).status).toBe(404);
    const unassigned = await signedIn(app, request, { tenantId, role: 'employee' });
    expect((await as(unassigned.token).post(`/api/v1/projects/${projectId}/files`, JPEG)).status).toBe(404);
  });

  it('shows the client only photos shared with them, and the client cannot upload', async () => {
    const { api, tenantId, projectId } = await setUp();
    const client = await addToProject(api, tenantId, projectId, 'client');
    const shared = await uploadPhoto(api, projectId, { shareWithClient: true });
    await uploadPhoto(api, projectId);
    const seen = await client.api.get(`/api/v1/projects/${projectId}/files`);
    expect(seen.body.items.map((f) => f.id)).toEqual([shared.id]);
    expect((await client.api.post(`/api/v1/projects/${projectId}/files`, JPEG)).status).toBe(403);
  });

  it('writes create, update and delete to the audit log', async () => {
    const { api, projectId } = await setUp();
    const photo = await uploadPhoto(api, projectId);
    const changed = await api.patch(`/api/v1/files/${photo.id}`, { caption: 'Front of the house', shareWithClient: true });
    expect(changed.body.file).toMatchObject({ caption: 'Front of the house', shareWithClient: true });
    expect((await api.del(`/api/v1/files/${photo.id}`)).status).toBe(204);
    expect((await api.get(`/api/v1/projects/${projectId}/files`)).body.items).toHaveLength(0);

    const { rows } = await query(`SELECT action, after_data FROM audit_log WHERE entity_id = $1 ORDER BY id`, [photo.id]);
    expect(rows.map((r) => r.action)).toEqual(['create', 'update', 'delete']);
    expect(rows[1].after_data).toEqual({ caption: 'Front of the house', shareWithClient: true });
  });

  it('lets a worker change only their own photo, and not share it', async () => {
    const { api, tenantId, projectId } = await setUp();
    const employee = await addToProject(api, tenantId, projectId, 'employee');
    const own = await uploadPhoto(employee.api, projectId);
    const ownersPhoto = await uploadPhoto(api, projectId);
    expect((await employee.api.patch(`/api/v1/files/${own.id}`, { caption: 'Frame up' })).status).toBe(200);
    expect((await employee.api.patch(`/api/v1/files/${own.id}`, { shareWithClient: true })).status).toBe(403);
    expect((await employee.api.del(`/api/v1/files/${ownersPhoto.id}`)).status).toBe(403);
  });
});
