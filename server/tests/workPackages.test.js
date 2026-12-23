// Trades on a project (CR-06): planned by the office, private to the business
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
    del: (url) => auth(request(app).delete(`/api/v1${url}`)),
  };
};

let tenantId;
let owner;
let projectId;
let stageId;
let subId;
let trades;
let costCodeId;
const trade = (name) => trades.find((t) => t.name === name).id;
const painting = (extra = {}) => ({
  tradeId: trade('Painter'), subcontractorId: subId, stageId, costCodeId, scope: 'Walls and ceilings, 2 coats',
  startsOn: '2027-05-10', endsOn: '2027-05-24', agreedPrice: '$16,900', retentionPct: '5', ...extra,
});
const add = (body, id = projectId) => owner.post(`/projects/${id}/work-packages`, body);

beforeAll(async () => {
  tenantId = await createTenant();
  subId = await createTenant({ businessName: 'Bright Painting' });
  owner = as(await signedIn(app, request, { tenantId }));
  trades = (await owner.get('/trade-categories')).body.items;
  projectId = (await owner.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  stageId = (await owner.post(`/projects/${projectId}/stages`, { name: 'Fixing' })).body.stages[0].id;
  costCodeId = (await owner.post('/cost-codes/starter')).body.items[0].id;
  await owner.post('/subcontractors', { contractorId: subId });
});
afterAll(async () => {
  await pool.end();
});

describe('Trades on a project (CR-06)', () => {
  it('plans a trade with a subcontractor and all the terms', async () => {
    const res = await add(painting());
    expect(res.status).toBe(201);
    expect(res.body.workPackage).toMatchObject({
      status: 'planned', trade: { name: 'Painter' }, subcontractor: { id: subId, businessName: 'Bright Painting' }, stage: { name: 'Fixing' },
      startsOn: '2027-05-10', endsOn: '2027-05-24', agreedPrice: '16900.00', retentionPct: 5, project: { name: '12 Wattle St' },
    });
    expect((await owner.get('/audit?type=work_package')).body.items[0].summary).toBe('Added Painter to 12 Wattle St');
  });

  it('needs only a trade at first, and our own team has no price', async () => {
    expect((await add({ tradeId: trade('Tiler') })).body.workPackage).toMatchObject({ status: 'not_assigned', subcontractor: null, agreedPrice: null, retentionPct: 0 });
    const own = await add(painting({ tradeId: trade('Carpenter'), inHouse: true }));
    expect(own.body.workPackage).toMatchObject({ status: 'in_house', subcontractor: null, agreedPrice: null, retentionPct: 0 });
    const { items } = (await owner.get(`/projects/${projectId}/work-packages`)).body;
    expect(items.map((w) => w.status).sort()).toEqual(['in_house', 'not_assigned', 'planned']);
  });

  it('shows a message on each wrong field', async () => {
    const bad = await add({ tradeId: 'x', startsOn: '2027-13-01', agreedPrice: '0', retentionPct: '21' });
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['agreedPrice', 'retentionPct', 'startsOn', 'tradeId']);
    expect((await add(painting({ endsOn: '2027-05-01' }))).body.error.fields.endsOn).toMatch(/on or after/);
    const stranger = await createTenant();
    const otherProject = (await owner.post('/projects', { name: 'Other', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
    const otherStage = (await owner.post(`/projects/${otherProject}/stages`, { name: 'Slab' })).body.stages[0].id;
    const wrong = await add(painting({ subcontractorId: stranger, stageId: otherStage, costCodeId: stranger }));
    expect(Object.keys(wrong.body.error.fields).sort()).toEqual(['costCodeId', 'stageId', 'subcontractorId']);
  });

  it('changes and removes a trade', async () => {
    const { id } = (await add(painting())).body.workPackage;
    const res = await owner.put(`/work-packages/${id}`, painting({ agreedPrice: '17500.50', stageId: '' }));
    expect(res.body.workPackage).toMatchObject({ agreedPrice: '17500.50', stage: null });
    expect((await owner.put(`/work-packages/${id}`, { tradeId: trade('Painter') })).body.workPackage.status).toBe('not_assigned');
    expect((await owner.del(`/work-packages/${id}`)).status).toBe(204);
    expect((await owner.get(`/work-packages/${id}`)).status).toBe(404);
  });

  it('keeps an expired subcontractor on its trade, but not on a new one (CT-09)', async () => {
    const { id } = (await add(painting())).body.workPackage;
    await owner.post(`/subcontractors/${subId}/expire`, {});
    expect((await owner.put(`/work-packages/${id}`, painting({ scope: 'Three coats' }))).status).toBe(200);
    expect((await add(painting())).body.error.fields.subcontractorId).toMatch(/active subcontractor/);
    await owner.post(`/subcontractors/${subId}/unexpire`);
  });

  it('keeps the trade when its stage is deleted, and refuses changes on a closed project', async () => {
    const id = (await owner.post('/projects', { name: 'Short job', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
    const stage = (await owner.post(`/projects/${id}/stages`, { name: 'Paint' })).body.stages[0].id;
    const w = (await add(painting({ stageId: stage }), id)).body.workPackage;
    await owner.del(`/stages/${stage}`);
    expect((await owner.get(`/work-packages/${w.id}`)).body.workPackage.stage).toBeNull();
    await owner.post(`/projects/${id}/close`);
    expect((await owner.put(`/work-packages/${w.id}`, painting({ stageId: '' }))).body.error.code).toBe('PROJECT_CLOSED');
    expect((await add(painting({ stageId: '' }), id)).body.error.code).toBe('PROJECT_CLOSED');
  });

  it('shows an assigned supervisor who comes and when, but never the money', async () => {
    const me = await signedIn(app, request, { tenantId, role: 'supervisor' });
    const supervisor = as(me);
    expect((await supervisor.get(`/projects/${projectId}/work-packages`)).status).toBe(404);
    await owner.post(`/projects/${projectId}/assignments`, { userId: me.userId });
    const { items } = (await supervisor.get(`/projects/${projectId}/work-packages`)).body;
    const seen = items.find((w) => w.status === 'planned');
    expect(seen).toMatchObject({ trade: { name: 'Painter' }, subcontractor: { businessName: 'Bright Painting' } });
    for (const key of ['agreedPrice', 'retentionPct', 'costCode']) expect(seen).not.toHaveProperty(key);
    expect((await supervisor.get(`/work-packages/${seen.id}`)).status).toBe(403);
    expect((await supervisor.post(`/projects/${projectId}/work-packages`, painting())).status).toBe(403);
  });

  it('is closed to workers, clients and other businesses, also the subcontractor while it is only a plan', async () => {
    const { id } = (await add(painting())).body.workPackage;
    for (const role of ['employee', 'client']) {
      const who = as(await signedIn(app, request, { tenantId, role }));
      expect((await who.get(`/projects/${projectId}/work-packages`)).status).toBe(403);
    }
    const sub = as(await signedIn(app, request, { tenantId: subId }));
    expect((await sub.get(`/work-packages/${id}`)).status).toBe(404);
    expect((await sub.put(`/work-packages/${id}`, painting())).status).toBe(404);
    expect((await sub.del(`/work-packages/${id}`)).status).toBe(404);
    expect((await sub.get(`/projects/${projectId}/work-packages`)).status).toBe(404);
    expect((await query('SELECT 1 FROM work_packages WHERE id = $1', [id])).rowCount).toBe(1);
  });
});
