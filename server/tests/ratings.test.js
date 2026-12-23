// Ratings of subcontractors (H5): by the main contractor and by the client, for finished jobs only
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, giveDocuments, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
let main; let mainId; let sub; let subId; let client; let otherClient; let projectId; let jobId;
beforeAll(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: `Bright Painting ${Date.now()}` });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  const me = await signedIn(app, request, { tenantId: mainId, role: 'client' });
  client = as(me);
  otherClient = as(await signedIn(app, request, { tenantId: mainId, role: 'client' }));
  projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, 'client')`, [mainId, projectId, me.userId]);
  await main.post('/subcontractors', { contractorId: subId });
  await giveDocuments(mainId, subId);
  const tradeId = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter').id;
  jobId = (await main.post(`/projects/${projectId}/work-packages`, { tradeId, subcontractorId: subId, scope: 'Walls', agreedPrice: '1000' })).body.workPackage.id;
  await main.post(`/work-packages/${jobId}/send`);
  await sub.post(`/jobs-for-others/${jobId}/accept`, { sentAt: (await sub.get(`/jobs-for-others/${jobId}`)).body.job.sentAt });
  await sub.post(`/jobs-for-others/${jobId}/start`);
});
afterAll(async () => { await pool.end(); });

const url = () => `/ratings/job/${jobId}`;
const stars = (quality, timeliness, communication, comment) => ({ quality, timeliness, communication, comment });

describe('Ratings of subcontractors (H5)', () => {
  it('wait until the job is complete', async () => {
    expect((await main.get(url())).body).toEqual({ canRate: false, items: [] });
    expect((await main.put(url(), stars(5, 5, 5))).body.error.code).toBe('JOB_NOT_COMPLETE');
    expect((await client.get('/ratings/to-rate')).body.items).toEqual([]);
    await sub.post(`/jobs-for-others/${jobId}/complete`);
    expect((await main.get(url())).body.canRate).toBe(true);
  });

  it('are given once by each side, can be changed, and are read by the subcontractor', async () => {
    expect((await main.put(url(), stars(5, 4, 3, 'Clean work'))).status).toBe(200);
    expect((await sub.get('/notifications')).body.items[0]).toMatchObject({ title: 'Harbour Build Co rated your work', link: '/ratings' });
    expect((await client.get('/ratings/to-rate')).body.items).toMatchObject([{ id: jobId, trade: 'Painter', rating: null }]);
    await client.put(url(), stars(2, 2, 2));
    await client.put(url(), stars(3, 3, 3, 'Better after a talk'));
    const { items, average } = (await sub.get('/ratings/received')).body;
    expect(items.map((r) => [r.side, r.quality, r.comment])).toEqual([['client', 3, 'Better after a talk'], ['builder', 5, 'Clean work']]);
    expect(items[0].by).toBeTruthy();
    expect(average).toEqual({ count: 2, average: 3.5, quality: 4, timeliness: 3.5, communication: 3 });
    expect((await sub.get(url())).body).toMatchObject({ canRate: false, items: [{ side: 'builder' }, { side: 'client' }] });
  });

  it('show other contractors the average only', async () => {
    const stranger = as(await signedIn(app, request));
    const name = (await query('SELECT business_name FROM tenants WHERE id = $1', [subId])).rows[0].business_name;
    const [found] = (await stranger.get(`/contractors?q=${encodeURIComponent(name)}`)).body.items;
    expect(found).toMatchObject({ rating: 3.5, ratingCount: 2 });
    expect(JSON.stringify(found)).not.toContain('Clean work');
    expect((await stranger.get(url())).status).toBe(404);
    expect((await main.get(`/subcontractors/${subId}`)).body.subcontractor.rating).toBe(3.5);
  });

  it('cannot come from the subcontractor, a stranger or the client of another project', async () => {
    const stranger = as(await signedIn(app, request));
    for (const who of [sub, stranger, otherClient]) expect((await who.put(url(), stars(5, 5, 5))).status).toBe(404);
    expect((await otherClient.get('/ratings/to-rate')).body.items).toEqual([]);
    const supervisor = as(await signedIn(app, request, { tenantId: mainId, role: 'supervisor' }));
    expect((await supervisor.put(url(), stars(5, 5, 5))).status).toBe(403);
    expect(Object.keys((await main.put(url(), stars(0, 6, 2.5))).body.error.fields).sort()).toEqual(['communication', 'quality', 'timeliness']);
  });
});
