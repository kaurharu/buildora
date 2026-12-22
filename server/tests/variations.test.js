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

describe('The answer to a variation (D2, D4)', () => {
  let project;
  beforeAll(async () => {
    project = (await as(owner).post('/projects', { name: 'Budget house', startDate: '2027-02-01', targetEndDate: '2027-08-30' })).body.project.id;
    await as(owner).post(`/projects/${project}/assignments`, { userId: client.userId });
    await as(owner).put(`/projects/${project}/budget`, { targetAmount: '1000', contractPrice: '1500', contingencyPct: '5', lines: [{ costCodeId: codes[0].id, targetAmount: '400' }] });
  });
  const budget = async () => (await as(owner).get(`/projects/${project}/budget`)).body;
  const endDate = async () => (await as(owner).get(`/projects/${project}`)).body.project.targetEndDate;
  async function priced(extra) {
    const { id } = await ask(client, { projectId: project });
    return (await as(owner).put(`/variations/${id}/price`, { costAmount: '100.10', markupPct: '10', extraDays: '3', costCodeId: codes[0].id, ...extra })).body.variation;
  }

  it('changes the budget and the end date only when the client approves, and only once', async () => {
    const v = await priced();
    expect((await budget()).budget).toMatchObject({ revisedTarget: '1000.00', revisedContractPrice: '1500.00', expectedProfit: '450.00' });
    const done = await as(client).post(`/variations/${v.id}/accept`, { pricedAt: v.pricedAt });
    expect(done.body.variation).toMatchObject({ status: 'approved', newEndDate: '2027-09-02', decidedByName: 'Test client' });
    expect((await as(client).post(`/variations/${v.id}/accept`, { pricedAt: v.pricedAt })).status).toBe(200);
    expect(await endDate()).toBe('2027-09-02');

    const now = await budget();
    // The typed amounts stay; 100.10 of cost and 110.11 of price come on top
    expect(now.budget).toMatchObject({ targetAmount: '1000.00', contractPrice: '1500.00', revisedTarget: '1100.10', revisedContractPrice: '1610.11', expectedProfit: '460.01' });
    expect(now.variations).toEqual({ count: 1, costAmount: '100.10', priceAmount: '110.11', lines: [{ costCodeId: codes[0].id, code: '01', name: 'Site works', cost: '100.10' }] });
    expect(now.costs.committedAmount).toBe('0.00'); // committed still means orders
    expect(await newest(owner)).toMatchObject({ kind: 'variation', title: `Variation ${v.number} approved` });

    expect((await as(owner).put(`/variations/${v.id}/price`, { costAmount: '1' })).body.error.code).toBe('VARIATION_DECIDED');
    expect((await as(owner).post(`/variations/${v.id}/reject`, { reason: 'Too late' })).body.error.code).toBe('VARIATION_DECIDED');
    expect((await as(owner).delete(`/projects/${project}`)).body.error.code).toBe('PROJECT_HAS_VARIATIONS');
  });

  it('adds up two approvals made at the same moment', async () => {
    const before = await endDate();
    const [a, b] = [await priced({ extraDays: '2', costCodeId: '' }), await priced({ extraDays: '4', costCodeId: '' })];
    await Promise.all([a, b].map((v) => as(client).post(`/variations/${v.id}/accept`, { pricedAt: v.pricedAt })));
    expect((new Date(await endDate()) - new Date(before)) / 86_400_000).toBe(6);
    expect((await budget()).variations.lines.find((l) => l.costCodeId === null).cost).toBe('200.20');
  });

  it('refuses an answer to a price that has changed, and a price that is not there', async () => {
    const v = await priced();
    await as(owner).put(`/variations/${v.id}/price`, { costAmount: '900' });
    for (const answer of ['accept', 'decline']) {
      expect((await as(client).post(`/variations/${v.id}/${answer}`, { pricedAt: v.pricedAt })).body.error.code).toBe('PRICE_CHANGED');
    }
    const bare = await ask(client, { projectId: project });
    expect((await as(client).post(`/variations/${bare.id}/accept`, { pricedAt: v.pricedAt })).body.error.code).toBe('NOT_PRICED');
  });

  it('keeps the budget as it was when the client declines or the builder rejects', async () => {
    const before = await budget();
    const v = await priced();
    const declined = await as(client).post(`/variations/${v.id}/decline`, { pricedAt: v.pricedAt, reason: 'Too expensive' });
    expect(declined.body.variation).toMatchObject({ status: 'declined', decisionReason: 'Too expensive' });

    const bare = await ask(client, { projectId: project });
    expect((await as(owner).post(`/variations/${bare.id}/reject`, { reason: ' ' })).body.error.fields.reason).toBeTruthy();
    await as(owner).post(`/variations/${bare.id}/reject`, { reason: 'The wall carries the roof' });
    expect((await as(client).get(`/variations/${bare.id}`)).body.variation).toMatchObject({ status: 'rejected', decisionReason: 'The wall carries the roof', newEndDate: null });
    expect(await newest(client)).toMatchObject({ title: `Variation ${bare.number} rejected`, body: 'Bigger window · The wall carries the roof' });
    expect(await budget()).toEqual(before);
  });

  it('lets the builder record an approval given outside the app, and keeps each side to its own answers', async () => {
    const v = await priced({ extraDays: '0' });
    expect((await as(owner).post(`/variations/${v.id}/approve`, { pricedAt: v.pricedAt })).body.error.fields.reason).toBeTruthy();
    expect((await as(owner).post(`/variations/${v.id}/accept`, { pricedAt: v.pricedAt })).status).toBe(403);
    expect((await as(client).post(`/variations/${v.id}/approve`, { pricedAt: v.pricedAt, reason: 'x' })).status).toBe(403);
    expect((await as(client).post(`/variations/${v.id}/reject`, { reason: 'x' })).status).toBe(403);
    const otherClient = await signedIn(app, request, { tenantId, role: 'client' });
    expect((await as(otherClient).post(`/variations/${v.id}/accept`, { pricedAt: v.pricedAt })).status).toBe(404);
    const done = await as(owner).post(`/variations/${v.id}/approve`, { pricedAt: v.pricedAt, reason: 'Signed on site' });
    expect(done.body.variation).toMatchObject({ status: 'approved', decisionReason: 'Signed on site', decidedByName: 'Test owner' });
  });
});
