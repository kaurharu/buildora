// Notice board (3.17), notification centre (6.4) and global search (6.3)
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
    patch: (url, body) => auth(request(app).patch(url)).send(body),
  };
};

async function setUp() {
  const tenantId = await createTenant();
  const owner = await signedIn(app, request, { tenantId });
  const worker = await signedIn(app, request, { tenantId, role: 'employee' });
  const client = await signedIn(app, request, { tenantId, role: 'client' });
  const api = as(owner.token);
  const projectId = (await api.post('/api/v1/projects', { name: '8 Jacaranda Ave', suburb: 'Toowong', startDate: '2026-11-01', targetEndDate: '2027-05-01' })).body.project.id;
  return { tenantId, owner, worker, client, api, projectId };
}

describe('Notice board (3.17)', () => {
  it('posts staff notices and everyone notices; clients see only the second', async () => {
    const { api, worker, client } = await setUp();
    expect((await as(worker.token).post('/api/v1/notices', { title: 'Hi', body: 'x' })).status).toBe(403);
    await api.post('/api/v1/notices', { title: 'Toolbox talk Friday 7am', body: 'Meet at the Toowong site.' });
    await api.post('/api/v1/notices', { title: 'Office closed 25 Dec', body: 'Merry Christmas!', audience: 'everyone', pinned: true });

    const staffView = await as(worker.token).get('/api/v1/notices');
    expect(staffView.body.items.map((n) => n.title)).toEqual(['Office closed 25 Dec', 'Toolbox talk Friday 7am']);
    expect(staffView.body.canPost).toBe(false);
    expect((await as(client.token).get('/api/v1/notices')).body.items.map((n) => n.title)).toEqual(['Office closed 25 Dec']);
  });
});

describe('Notification centre (6.4)', () => {
  it('notifies on notices, project assignment and photos shared with the client', async () => {
    const { api, worker, client, projectId } = await setUp();
    await api.post('/api/v1/notices', { title: 'Rain day', body: 'No work tomorrow.' });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: worker.userId });
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });
    const start = await api.post(`/api/v1/projects/${projectId}/files`, { fileName: 'frame.jpg', mimeType: 'image/jpeg', sizeBytes: 9, shareWithClient: true, caption: 'Frame up' });
    await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(9), 'image/jpeg');
    await api.post(`/api/v1/files/${start.body.file.id}/confirm`);

    const workerBell = await as(worker.token).get('/api/v1/notifications');
    expect(workerBell.body.items.map((n) => n.title)).toEqual(['You were added to 8 Jacaranda Ave', 'Notice: Rain day']);
    expect(workerBell.body.unreadCount).toBe(2);

    const clientBell = await as(client.token).get('/api/v1/notifications');
    expect(clientBell.body.items[0]).toMatchObject({ title: 'New photo on 8 Jacaranda Ave', body: 'Frame up', link: `/projects/${projectId}?tab=photos` });
    expect(clientBell.body.items.map((n) => n.title)).not.toContain('Notice: Rain day');

    // Someone else cannot mark the worker's notification as read
    await as(client.token).post(`/api/v1/notifications/${workerBell.body.items[1].id}/read`);
    const one = await as(worker.token).post(`/api/v1/notifications/${workerBell.body.items[0].id}/read`);
    expect(one.body.unreadCount).toBe(1);
    expect((await as(worker.token).post('/api/v1/notifications/read-all')).body.unreadCount).toBe(0);
  });
});

describe('Global search (6.3)', () => {
  it('finds projects, people and files, within the user\'s scope', async () => {
    const { api, worker, client, projectId, tenantId } = await setUp();
    const start = await api.post(`/api/v1/projects/${projectId}/files`, { fileName: 'jacaranda-plans.pdf', mimeType: 'application/pdf', sizeBytes: 9, kind: 'document', category: 'Plans and drawings' });
    await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(9), 'application/pdf');
    await api.post(`/api/v1/files/${start.body.file.id}/confirm`);

    const all = await api.get('/api/v1/search?q=jacaranda');
    expect(all.body.projects.map((p) => p.name)).toEqual(['8 Jacaranda Ave']);
    expect(all.body.files.map((f) => f.name)).toEqual(['jacaranda-plans.pdf']);
    expect((await api.get('/api/v1/search?q=test')).body.people.length).toBeGreaterThanOrEqual(3);

    // Not assigned yet: the worker finds nothing; the client never sees unshared files or people
    expect((await as(worker.token).get('/api/v1/search?q=jacaranda')).body.projects).toHaveLength(0);
    await api.post(`/api/v1/projects/${projectId}/assignments`, { userId: client.userId });
    const clientSearch = await as(client.token).get('/api/v1/search?q=jacaranda');
    expect(clientSearch.body).toMatchObject({ files: [], people: [] });
    expect(clientSearch.body.projects).toHaveLength(1);

    const other = await signedIn(app, request, {});
    expect((await as(other.token).get('/api/v1/search?q=jacaranda')).body.projects).toHaveLength(0);
    expect(tenantId).toBeTruthy();
  });
});
