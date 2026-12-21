// C6: progress photos per stage, counted on the project screen
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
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
  };
};

async function upload(api, projectId, body) {
  const start = await api.post(`/api/v1/projects/${projectId}/files`, { fileName: 'p.jpg', mimeType: 'image/jpeg', sizeBytes: 10, ...body });
  await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(10), 'image/jpeg');
  await api.post(`/api/v1/files/${start.body.file.id}/confirm`);
}

describe('Progress photos per stage (C6)', () => {
  it('counts photos per stage and lets an assigned worker add them', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const api = as(owner.token);
    const projectId = (await api.post('/api/v1/projects', { name: 'Lot 4', startDate: '2026-11-01', targetEndDate: '2027-03-01' })).body.project.id;
    const stageId = (await api.post(`/api/v1/projects/${projectId}/stages`, { name: 'Frame' })).body.stages[0].id;
    const worker = await signedIn(app, request, { tenantId, role: 'employee' });
    const client = await signedIn(app, request, { tenantId, role: 'client' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: worker.userId });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });

    const workerView = await as(worker.token).get(`/api/v1/projects/${projectId}`);
    expect(workerView.body.permissions).toMatchObject({ canEdit: false, canAddPhotos: true });
    await upload(as(worker.token), projectId, { stageId });
    await upload(api, projectId, { stageId, shareWithClient: true });

    expect((await api.get(`/api/v1/projects/${projectId}`)).body.stages[0].photoCount).toBe(2);
    const clientView = await as(client.token).get(`/api/v1/projects/${projectId}`);
    expect(clientView.body.stages[0].photoCount).toBe(1);
    expect(clientView.body.permissions.canAddPhotos).toBe(false);
  });
});
