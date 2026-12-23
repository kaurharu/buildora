// A job goes from the main contractor to the subcontractor and back (CR-06)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, giveDocuments, signedIn } from './helpers.js';

const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
    del: (url) => auth(request(app).delete(`/api/v1${url}`)),
  };
};

let subId;
let main;
let sub;
let stranger;
let terms;
let costCodeId;

beforeAll(async () => {
  const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: 'Bright Painting' });
  main = as(await signedIn(app, request, { tenantId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  stranger = as(await signedIn(app, request, { tenantId: await createTenant() }));
  await main.post('/subcontractors', { contractorId: subId });
  await giveDocuments(tenantId, subId);
  const painter = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter');
  costCodeId = (await main.post('/cost-codes/starter')).body.items[0].id;
  terms = { tradeId: painter.id, subcontractorId: subId, scope: 'Walls, 2 coats', agreedPrice: '16900', retentionPct: '5', costCodeId };
});
afterAll(async () => {
  await pool.end();
});

const newProject = async () => (await main.post('/projects', { name: '12 Wattle St', suburb: 'Nerang', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
const plan = async (projectId, extra = {}) => (await main.post(`/projects/${projectId}/work-packages`, { ...terms, ...extra })).body.workPackage.id;
const send = (id) => main.post(`/work-packages/${id}/send`);
const accept = async (id) => sub.post(`/jobs-for-others/${id}/accept`, { sentAt: (await sub.get(`/jobs-for-others/${id}`)).body.job.sentAt });
const accepted = async (projectId) => {
  const id = await plan(projectId);
  await send(id);
  expect((await accept(id)).status).toBe(200);
  return id;
};
const titles = async (who) => (await who.get('/notifications')).body.items.map((n) => n.title);

describe('Jobs for other contractors (CR-06)', () => {
  it('goes from sent to complete, with both offices told', async () => {
    const id = await plan(await newProject());
    expect((await send(id)).body.workPackage.status).toBe('sent');
    expect(await titles(sub)).toContain('New job from Harbour Build Co: Painter');
    expect((await sub.get('/jobs-for-others?group=new')).body.items.map((j) => j.id)).toContain(id);

    expect((await accept(id)).body.job.status).toBe('accepted');
    expect((await sub.get('/jobs-for-others?group=active')).body.items.map((j) => j.id)).toContain(id);
    expect((await sub.post(`/jobs-for-others/${id}/start`)).body.job.status).toBe('working');
    expect((await sub.post(`/jobs-for-others/${id}/complete`)).body.job).toMatchObject({ status: 'complete', completedAt: expect.any(String) });
    expect(await titles(main)).toEqual(expect.arrayContaining(['Bright Painting accepted Painter', 'Bright Painting started Painter', 'Bright Painting finished Painter']));
    expect((await main.get('/audit?type=work_package')).body.items[0].summary).toBe('Bright Painting finished Painter on 12 Wattle St');
    expect((await sub.get('/audit?type=work_package')).body.items[0].summary).toBe('Finished Painter on 12 Wattle St for Harbour Build Co');

    expect((await main.post(`/work-packages/${id}/reopen`)).body.workPackage).toMatchObject({ status: 'working', completedAt: null });
  });

  it('shows the subcontractor its own job only, without private things', async () => {
    const projectId = await newProject();
    const id = await plan(projectId);
    expect((await sub.get(`/jobs-for-others/${id}`)).status).toBe(404); // still a plan
    await send(id);
    const { job } = (await sub.get(`/jobs-for-others/${id}`)).body;
    expect(job).toMatchObject({ trade: 'Painter', agreedPrice: '16900.00', retentionPct: 5, contractor: { businessName: 'Harbour Build Co' }, project: { name: '12 Wattle St', address: 'Nerang' } });
    expect(JSON.stringify(job)).not.toMatch(/cost_?code|tenant|budget/i);
    expect((await sub.get(`/projects/${projectId}`)).status).toBe(404);
    expect((await stranger.get(`/jobs-for-others/${id}`)).status).toBe(404);
    expect((await stranger.post(`/jobs-for-others/${id}/accept`, { sentAt: job.sentAt })).status).toBe(404);
    expect((await main.post(`/jobs-for-others/${id}/accept`, { sentAt: job.sentAt })).status).toBe(404); // nobody accepts for them
    for (const role of ['supervisor', 'employee', 'client']) {
      const who = as(await signedIn(app, request, { tenantId: subId, role }));
      expect((await who.get('/jobs-for-others')).status).toBe(403);
    }
  });

  it('cannot accept a price that was changed after the page was opened', async () => {
    const id = await plan(await newProject());
    await send(id);
    const { sentAt } = (await sub.get(`/jobs-for-others/${id}`)).body.job;
    expect((await main.put(`/work-packages/${id}`, { ...terms, agreedPrice: '100' })).body.error.code).toBe('JOB_SENT');
    await main.post(`/work-packages/${id}/withdraw`);
    expect((await sub.get(`/jobs-for-others/${id}`)).status).toBe(404);
    await main.put(`/work-packages/${id}`, { ...terms, agreedPrice: '100' });
    await send(id);
    const old = await sub.post(`/jobs-for-others/${id}/accept`, { sentAt });
    expect([old.status, old.body.error.code]).toEqual([409, 'JOB_CHANGED']);
    expect((await accept(id)).body.job).toMatchObject({ status: 'accepted', agreedPrice: '100.00' });
  });

  it('can be declined with a reason, changed and sent again', async () => {
    const id = await plan(await newProject());
    await send(id);
    await sub.post(`/jobs-for-others/${id}/decline`, { reason: 'Too busy in May' });
    expect((await main.get(`/work-packages/${id}`)).body.workPackage).toMatchObject({ status: 'declined', reason: 'Too busy in May' });
    expect((await main.put(`/work-packages/${id}`, { ...terms, startsOn: '2027-06-01' })).body.workPackage).toMatchObject({ status: 'planned', reason: null });
    expect((await send(id)).body.workPackage.status).toBe('sent');
  });

  it('refuses steps in the wrong order, and two answers at once', async () => {
    const id = await plan(await newProject());
    expect((await main.post(`/work-packages/${id}/withdraw`)).status).toBe(409);
    await send(id);
    expect((await send(id)).status).toBe(409);
    expect((await sub.post(`/jobs-for-others/${id}/start`)).status).toBe(409);
    const answers = await Promise.all([accept(id), sub.post(`/jobs-for-others/${id}/decline`, {})]);
    expect(answers.map((r) => r.status).filter((s) => s === 200)).toHaveLength(1);
  });

  it('needs the scope, the price and an active subcontractor before sending', async () => {
    const projectId = await newProject();
    expect((await send(await plan(projectId, { scope: '' }))).body.error.code).toBe('JOB_INCOMPLETE');
    expect((await send(await plan(projectId, { agreedPrice: '' }))).body.error.code).toBe('JOB_INCOMPLETE');
    const id = await plan(projectId);
    await main.post(`/subcontractors/${subId}/expire`, {});
    expect((await send(id)).body.error.code).toBe('SUBCONTRACTOR_EXPIRED');
    await main.post(`/subcontractors/${subId}/unexpire`);
    await query(`UPDATE tenants SET status = 'pending' WHERE id = $1`, [subId]);
    expect((await send(id)).body.error.code).toBe('SUBCONTRACTOR_NOT_ACTIVE');
    await query(`UPDATE tenants SET status = 'active' WHERE id = $1`, [subId]);
  });

  it('counts as committed from accepting until cancelling, in the budget and in the reports', async () => {
    const projectId = await newProject();
    const id = await plan(projectId);
    await send(id);
    const committed = async () => {
      const report = (await main.get('/reports/projects')).body.items.find((p) => p.id === projectId).committed;
      const { costs } = (await main.get(`/projects/${projectId}/budget`)).body;
      expect(Number(costs.committedAmount)).toBe(Number(report));
      return costs;
    };
    expect(Number((await committed()).committedAmount)).toBe(0);
    await accept(id);
    expect(await committed()).toMatchObject({ committedAmount: '16900.00', actualAmount: '0.00', lines: [{ costCodeId, committed: '16900.00', packageCount: 1, orderCount: 0 }] });
    await main.put(`/work-packages/${id}/cost-code`, { costCodeId: '' });
    expect((await committed()).lines).toMatchObject([{ costCodeId: null, committed: '16900.00' }]);

    expect((await main.post(`/work-packages/${id}/cancel`, { reason: ' ' })).body.error.fields.reason).toBe('Write a short reason');
    await main.post(`/work-packages/${id}/cancel`, { reason: 'Client changed plans' });
    expect(Number((await committed()).committedAmount)).toBe(0);
    expect((await sub.get(`/jobs-for-others/${id}`)).body.job).toMatchObject({ status: 'cancelled', reason: 'Client changed plans' });
  });

  it('fixes the terms after accepting, and keeps the project', async () => {
    const projectId = await newProject();
    const id = await accepted(projectId);
    expect((await main.put(`/work-packages/${id}`, terms)).body.error.code).toBe('JOB_ACCEPTED');
    expect((await main.del(`/work-packages/${id}`)).body.error.code).toBe('JOB_ACCEPTED');
    expect((await main.del(`/projects/${projectId}`)).body.error.code).toBe('PROJECT_HAS_SUBCONTRACTORS');
    await main.post(`/projects/${projectId}/close`);
    expect((await sub.post(`/jobs-for-others/${id}/start`)).body.error.code).toBe('PROJECT_CLOSED');
  });
});
