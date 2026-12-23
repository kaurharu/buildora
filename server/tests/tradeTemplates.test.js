// The built-in stage templates of each trade, and starting a project with a changed one
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { TRADES } from '../src/db/seeds/data.js';
import { TRADE_TEMPLATES } from '../src/modules/specs/tradeTemplates.js';
import { createTenant, signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = ({ token }) => {
  const call = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: call('get'), post: call('post') };
};
const PROJECT = { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' };

describe('Built-in templates', () => {
  it('has one for every trade, with texts that fit a stage and a job', async () => {
    expect(TRADE_TEMPLATES).toHaveLength(54);
    expect(new Set(TRADE_TEMPLATES.map((t) => t.key)).size).toBe(54);
    const { rows } = await query('SELECT lower(name) AS name FROM trade_categories');
    const trades = new Set(rows.map((r) => r.name));
    for (const trade of TRADES) expect(TRADE_TEMPLATES.some((t) => t.trade === trade), trade).toBe(true);
    for (const t of TRADE_TEMPLATES) {
      if (t.trade) expect(trades, t.name).toContain(t.trade.toLowerCase());
      expect(new Set(t.stages.map((s) => s.name)).size).toBe(t.stages.length);
      for (const s of t.stages) {
        expect(s.name.length).toBeLessThanOrEqual(80);
        expect(s.jobs.length).toBeGreaterThan(1);
        expect(new Set(s.jobs).size, `${t.name}, ${s.name}`).toBe(s.jobs.length);
      }
    }
  });

  it('marks the templates of the business\'s own trades', async () => {
    const tenantId = await createTenant();
    await query(`INSERT INTO tenant_trades (tenant_id, trade_category_id) SELECT $1, id FROM trade_categories WHERE name IN ('Tiler', 'Glazier')`, [tenantId]);
    const { body } = await as(await signedIn(app, request, { tenantId })).get('/stage-templates');
    expect(body.items).toEqual([]);
    expect(body.builtIn.filter((t) => t.isMyTrade).map((t) => t.name)).toEqual(['Tilers', 'Tilers short list', 'Glaziers', 'Glaziers short list']);
    expect(body.builtIn[0]).toMatchObject({ name: 'Builders', stages: expect.arrayContaining([expect.objectContaining({ name: 'Foundations and Slab' })]) });
  });
});

describe('Stages in one go', () => {
  it('starts a project with the changed list, in order', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    const [builders] = TRADE_TEMPLATES;
    const whole = await boss.post('/projects', { ...PROJECT, stages: builders.stages });
    expect(whole.status).toBe(201);
    expect(whole.body.stages.map(({ name, jobs }) => ({ name, jobs: jobs.map((j) => j.title) }))).toEqual(builders.stages);
    expect(whole.body.project).toMatchObject({ jobsTotal: 128, jobsDone: 0, progressPct: 0 });

    const added = await boss.post(`/projects/${whole.body.project.id}/stages/import`, { stages: [{ name: 'Pool', jobs: ['Dig', 'Fill'] }, { name: 'Extras', jobs: [] }] });
    expect(added.status).toBe(201);
    expect(added.body.stages.slice(-2).map((s) => [s.name, s.jobsTotal])).toEqual([['Pool', 2], ['Extras', 0]]);
    expect(added.body.project.jobsTotal).toBe(130);
  });

  it('is checked, and saves nothing when something is wrong', async () => {
    const tenantId = await createTenant();
    const boss = as(await signedIn(app, request, { tenantId }));
    expect((await boss.post('/projects', { ...PROJECT, stages: [{ name: '', jobs: [] }] })).status).toBe(400);
    expect((await boss.get('/projects')).body.items).toEqual([]);
    const { id } = (await boss.post('/projects', PROJECT)).body.project;
    const url = `/projects/${id}/stages/import`;
    expect((await boss.post(url, { stages: [] })).status).toBe(400);
    const list = { stages: [{ name: 'Slab', jobs: ['Pour'] }] };
    expect((await as(await signedIn(app, request, { tenantId, role: 'supervisor' })).post(url, list)).status).toBeGreaterThanOrEqual(403);
    expect((await as(await signedIn(app, request)).post(url, list)).status).toBe(404);
    const admin = as(await signedIn(app, request, { tenantId, role: 'office_admin', areas: ['projects'] }));
    expect((await admin.post(url, list)).status).toBe(403);
    expect((await admin.post('/projects', { ...PROJECT, ...list })).status).toBe(403);
    expect((await admin.post('/projects', PROJECT)).status).toBe(201);
  });
});
