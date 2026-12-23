// A picture for each material (E3, CR-08)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { simulateBrowserUpload, storage } from '../src/lib/storage.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    delete: (url) => auth(request(app).delete(V1 + url)),
  };
};
const jpeg = { fileName: 'pine.jpg', mimeType: 'image/jpeg', sizeBytes: 50 };
const pathOf = (start) => start.body.upload.url.replace('memory://upload/', '');

let tenantId;
let api;
let material;
beforeAll(async () => {
  tenantId = await createTenant();
  api = as((await signedIn(app, request, { tenantId })).token);
  const category = (await api.post('/material-categories', { name: 'Timber' })).body.items[0];
  const itemType = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0];
  const body = { categoryId: category.id, itemTypeId: itemType.id };
  material = (await api.post('/materials', { ...body, name: 'Pine' })).body.material;
  await api.post('/materials', { ...body, name: 'Zinc strap' });
});
afterAll(async () => {
  await pool.end();
});

async function addPicture(contentType = 'image/jpeg') {
  const start = await api.post(`/materials/${material.id}/picture`, jpeg);
  await simulateBrowserUpload(pathOf(start), Buffer.alloc(50), contentType);
  return { start, done: await api.post(`/materials/${material.id}/picture/${start.body.fileId}/confirm`) };
}

describe('Material pictures', () => {
  let first;

  it('adds a picture and shows it in the library, leaving others empty', async () => {
    first = await addPicture();
    expect(first.done.body.material.pictureUrl).toContain(pathOf(first.start));
    const { items } = (await api.get('/materials?limit=50')).body;
    expect(items.map((m) => [m.name, Boolean(m.pictureUrl)])).toEqual([['Pine', true], ['Zinc strap', false]]);
  });

  it('replaces the old picture and deletes it from storage; confirming twice is safe', async () => {
    const second = await addPicture();
    expect(second.done.body.material.pictureUrl).toContain(pathOf(second.start));
    expect(await storage.info(pathOf(first.start))).toBeNull();
    const again = await api.post(`/materials/${material.id}/picture/${second.start.body.fileId}/confirm`);
    expect(again.body.material.pictureUrl).toContain(pathOf(second.start));
    expect(await storage.info(pathOf(second.start))).not.toBeNull();
  });

  it('refuses a PDF, a file that never arrived and a file that is not a picture', async () => {
    const pdf = await api.post(`/materials/${material.id}/picture`, { fileName: 'a.pdf', mimeType: 'application/pdf', sizeBytes: 5 });
    expect(pdf.body.error.fields).toHaveProperty('mimeType');
    const start = await api.post(`/materials/${material.id}/picture`, jpeg);
    expect((await api.post(`/materials/${material.id}/picture/${start.body.fileId}/confirm`)).body.error.code).toBe('UPLOAD_MISSING');
    const { start: fake, done } = await addPicture('application/pdf');
    expect(done.body.error.code).toBe('NOT_A_PICTURE');
    expect(await storage.info(pathOf(fake))).toBeNull();
  });

  it('is private to the business, and a supervisor can see but not change it', async () => {
    const other = as((await signedIn(app, request)).token);
    expect((await other.post(`/materials/${material.id}/picture`, jpeg)).status).toBe(404);
    expect((await other.delete(`/materials/${material.id}/picture`)).status).toBe(404);
    const person = await signedIn(app, request, { tenantId, role: 'supervisor' });
    await openOrders(tenantId, person.userId);
    const supervisor = as(person.token);
    expect((await supervisor.get(`/materials/${material.id}`)).body.material.pictureUrl).toBeTruthy();
    expect((await supervisor.delete(`/materials/${material.id}/picture`)).status).toBe(403);
  });

  it('removes the picture', async () => {
    expect((await api.delete(`/materials/${material.id}/picture`)).body.material.pictureUrl).toBeNull();
    expect((await api.get('/audit?type=material&q=picture')).body.items.map((i) => i.summary))
      .toEqual(['Removed the picture of Pine', 'Changed the picture of Pine', 'Added the picture of Pine']);
  });
});
