// Variations (1.13, D1, D3): a client asks with photos, the builder answers with cost and extra days
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};

let tenantId, owner, client, projectId, otherProject, codes;
beforeAll(async () => {
  tenantId = await createTenant();
  await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [tenantId]);
  owner = await signedIn(app, request, { tenantId });
  client = await signedIn(app, request, { tenantId, role: 'client' });
  const project = async (name) => (await as(owner).post('/projects', { name, startDate: '2027-02-01', targetEndDate: '2027-08-30' })).body.project.id;
  projectId = await project('12 Wattle St');
  otherProject = await project('Someone else’s house');
  await as(owner).post(`/projects/${projectId}/assignments`, { userId: client.userId });
  codes = (await as(owner).post('/cost-codes/starter')).body.items;
});
afterAll(() => pool.end());

const body = (extra) => ({ projectId, title: 'Bigger window', description: 'Make the kitchen window 2.4 m wide', ...extra });
const ask = async (who = client, extra) => (await as(who).post('/variations', body(extra))).body.variation;
const newest = async (who) => (await as(who).get('/notifications')).body.items[0];
async function addPhoto(who, id, { type = 'image/jpeg' } = {}) {
  const start = await as(who).post(`/variations/${id}/photos`, { fileName: 'wall.jpg', mimeType: 'image/jpeg', sizeBytes: 100 });
  if (start.status !== 201) return start;
  await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(100), type);
  return as(who).post(`/variations/${id}/photos/${start.body.fileId}/confirm`);
}

describe('Variations (1.13, D1, D3)', () => {
  it('lets a client ask for a change with photos, and tells the builder', async () => {
    const v = await ask();
    expect(v).toMatchObject({ number: 'V-0001', status: 'requested', projectName: '12 Wattle St', fromClient: true, price: null, total: null, newEndDate: null, photos: [] });
    expect(await newest(owner)).toMatchObject({ kind: 'variation', title: 'Change requested on 12 Wattle St', body: 'V-0001 · Bigger window', link: `/variations/${v.id}` });

    expect((await addPhoto(client, v.id)).body.variation.photos).toEqual([{ id: expect.any(String), name: 'wall.jpg', url: expect.stringContaining(`/variation/${v.id}/`) }]);
    expect((await addPhoto(client, v.id, { type: 'text/html' })).body.error.code).toBe('NOT_A_PICTURE');
    expect((await as(owner).get(`/variations/${v.id}`)).body.variation.photos).toHaveLength(1);
    expect((await as(owner).get(`/projects/${projectId}/files`)).body.items).toEqual([]); // not in the project's photo tab
  });

  it('gives the client the price and new end date, but never the cost behind them', async () => {
    const { id } = await ask();
    const input = { costAmount: '$1,000.10', markupPct: '12.5', extraDays: '3', costCodeId: codes[0].id, reply: 'The frame must be changed too.' };
    const priced = (await as(owner).put(`/variations/${id}/price`, input)).body.variation;
    expect(priced).toMatchObject({ status: 'priced', costAmount: '1000.10', markupPct: 12.5, costCodeId: codes[0].id, price: '1125.11', gst: '112.51', total: '1237.62' });

    const seen = (await as(client).get(`/variations/${id}`)).body.variation;
    expect(seen).toMatchObject({ price: '1125.11', total: '1237.62', extraDays: 3, endDate: '2027-08-30', newEndDate: '2027-09-02', reply: input.reply });
    const listed = (await as(client).get('/variations')).body.items.find((i) => i.id === id);
    for (const view of [seen, listed]) {
      for (const secret of ['costAmount', 'markupPct', 'costCodeId', 'costCode']) expect(view).not.toHaveProperty(secret);
    }
    expect(await newest(client)).toMatchObject({ kind: 'variation', title: 'Price for your change on 12 Wattle St', body: 'Bigger window · $1,237.62, 3 extra days' });
    expect((await addPhoto(client, id)).body.error.code).toBe('ALREADY_PRICED');

    // The rate is fixed with the price; pricing it again uses today's rate
    await query('UPDATE tenants SET gst_registered = false WHERE id = $1', [tenantId]);
    expect((await as(client).get(`/variations/${id}`)).body.variation.gst).toBe('112.51');
    expect((await as(owner).put(`/variations/${id}/price`, { costAmount: '0' })).body.variation).toMatchObject({ total: '0.00', extraDays: 0, costCode: null });
    await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [tenantId]);
  });

  it('shows a message on each wrong field', async () => {
    const wrong = await as(client).post('/variations', { projectId: '', title: '', description: ' ' });
    expect(Object.keys(wrong.body.error.fields).sort()).toEqual(['description', 'projectId', 'title']);
    const { id } = await ask();
    const price = await as(owner).put(`/variations/${id}/price`, { costAmount: '', markupPct: '900', extraDays: '1.5' });
    expect(Object.keys(price.body.error.fields).sort()).toEqual(['costAmount', 'extraDays', 'markupPct']);
    const code = await as(owner).put(`/variations/${id}/price`, { costAmount: '5', costCodeId: projectId });
    expect(Object.keys(code.body.error.fields)).toEqual(['costCodeId']);
  });

  it('keeps variations inside the project and the business', async () => {
    const mine = await ask(owner, { projectId: otherProject, title: 'Rock under the slab' });
    expect(mine.fromClient).toBe(false);
    expect((await as(client).get(`/variations/${mine.id}`)).status).toBe(404);
    expect((await addPhoto(client, mine.id)).status).toBe(404);
    expect((await as(client).get('/variations')).body.items.map((i) => i.id)).not.toContain(mine.id);
    expect((await as(client).post('/variations', body({ projectId: otherProject }))).body.error.fields.projectId).toBeTruthy();
    expect((await as(client).put(`/variations/${mine.id}/price`, { costAmount: '5' })).status).toBe(403);

    const stranger = await signedIn(app, request);
    expect((await as(stranger).get(`/variations/${mine.id}`)).status).toBe(404);
    expect((await as(stranger).put(`/variations/${mine.id}/price`, { costAmount: '5' })).status).toBe(404);
    expect((await as(await signedIn(app, request, { tenantId, role: 'supervisor' })).get('/variations')).status).toBe(403);
  });

  it('filters by status, and a closed project takes no more changes', async () => {
    const { id } = await ask();
    const only = async (status) => (await as(owner).get(`/variations?status=${status}`)).body.items;
    expect((await only('requested')).map((v) => v.id)).toContain(id);
    expect((await only('priced')).map((v) => v.id)).not.toContain(id);
    await query(`UPDATE projects SET status = 'closed' WHERE id = $1`, [projectId]);
    expect((await as(owner).get(`/variations/${id}`)).body.variation.canChange).toBe(false);
    for (const res of [await as(client).post('/variations', body()), await as(owner).put(`/variations/${id}/price`, { costAmount: '5' }), await addPhoto(client, id)]) {
      expect(res.body.error.code).toBe('PROJECT_CLOSED');
    }
  });
});
