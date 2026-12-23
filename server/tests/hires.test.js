// Hired equipment (G4): ask, price, book, return, and the cost on the project's budget
import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { runAssetJobs } from '../src/jobs/assetJobs.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { seal } from '../src/lib/secretBox.js';
import { signedIn } from './helpers.js';

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const day = (n) => addDays(todayLocal(), n);
let owner; let body; let costCodeId;
beforeAll(async () => {
  owner = as(await signedIn(app, request));
  const supplier = (await owner.post('/suppliers', { businessName: 'City Hire', contactName: 'Jo Park', email: 'desk@cityhire.example' })).body.supplier;
  const project = await newProject('Lot 12');
  costCodeId = (await owner.post('/cost-codes', { code: '900', name: 'Plant hire' })).body.items?.find((c) => c.code === '900')?.id
    ?? (await owner.get('/cost-codes')).body.items.find((c) => c.code === '900').id;
  body = { machine: '5 tonne excavator', supplierId: supplier.id, projectId: project, costCodeId, firstDay: day(2), lastDay: day(4), notes: 'With a 600 mm bucket' };
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
afterAll(async () => { await pool.end(); });
const newProject = async (name) => (await owner.post('/projects', { name, startDate: '2026-01-05', targetEndDate: '2029-11-30' })).body.project.id;
const plan = async (more) => (await owner.post('/hires', { ...body, ...more })).body.hire;
const price = { dayRate: '200', deliveryFee: '150.50' };
async function booked(more) {
  const { id } = await plan(more);
  await owner.put(`/hires/${id}/quote`, price);
  await owner.post(`/hires/${id}/book`, price);
  return id;
}
const move = (id, first, last) => query('UPDATE hires SET first_day = $2, last_day = $3 WHERE id = $1', [id, day(first), day(last)]);
const costs = async (projectId) => (await owner.get(`/projects/${projectId}/budget`)).body.costs;

describe('Hired equipment (G4)', () => {
  it('goes from the plan to the price and the booking', async () => {
    const hire = await plan();
    expect(hire).toMatchObject({ status: 'draft', days: 3, total: null, costCode: '900 Plant hire' });
    const { email } = (await owner.get(`/hires/${hire.id}/email`)).body;
    expect(email).toMatchObject({ to: 'desk@cityhire.example', subject: 'Hire request: 5 tonne excavator' });
    expect(email.body).toContain('Hi Jo Park,');
    expect((await owner.post(`/hires/${hire.id}/asked`)).body.hire.status).toBe('requested');
    expect((await owner.put(`/hires/${hire.id}`, body)).status).toBe(409);
    expect(Object.keys((await owner.put(`/hires/${hire.id}/quote`, { dayRate: '', deliveryFee: 'x' })).body.error.fields).sort()).toEqual(['dayRate', 'deliveryFee']);
    expect((await owner.put(`/hires/${hire.id}/quote`, price)).body.hire).toMatchObject({ status: 'quoted', total: '750.50', spent: '0.00' });
    expect((await owner.post(`/hires/${hire.id}/book`, { dayRate: '180', deliveryFee: '0' })).body.error.code).toBe('HIRE_CHANGED');
    expect((await owner.post(`/hires/${hire.id}/book`, price)).body.hire.status).toBe('booked');
    expect((await owner.post(`/hires/${hire.id}/cancel`)).body.hire.status).toBe('cancelled');
  });

  it('puts the cost on the budget: nothing before the booking, then day by day', async () => {
    const projectId = await newProject('Lot 13');
    const { id } = await plan({ projectId });
    await owner.put(`/hires/${id}/quote`, price);
    expect((await costs(projectId)).committedAmount).toBe('0.00');
    await owner.post(`/hires/${id}/book`, price);
    expect(await costs(projectId)).toMatchObject({ committedAmount: '750.50', actualAmount: '0.00', lines: [{ costCodeId, hireCount: 1 }] });
    await move(id, -1, 3); // the second of five days
    expect(await costs(projectId)).toMatchObject({ committedAmount: '1150.50', actualAmount: '550.50' });
    await move(id, -4, -2); // two days late, and still not back
    expect(await costs(projectId)).toMatchObject({ committedAmount: '1150.50', actualAmount: '1150.50' });
    expect((await owner.get(`/hires/${id}`)).body.hire).toMatchObject({ overdue: true, days: 5 });
    expect((await owner.post(`/hires/${id}/cancel`)).body.error.code).toBe('HIRE_STARTED');
    const back = (await owner.post(`/hires/${id}/return`, { returnedOn: day(-1), rating: 4, ratingNote: 'Clean machine' })).body.hire;
    expect(back).toMatchObject({ status: 'returned', days: 4, total: '950.50', spent: '950.50', overdue: false });
    expect(await costs(projectId)).toMatchObject({ committedAmount: '950.50', actualAmount: '950.50' });
    const report = (await owner.get('/reports/projects')).body;
    expect(JSON.stringify(report)).toContain('950.50');
    expect((await owner.get('/hires/choices')).body.companies).toMatchObject([{ name: 'City Hire', hires: 1, rating: 4 }]);
  });

  it('sends the request from the own mailbox once, and goes back when it was not sent', async () => {
    await query(`INSERT INTO mail_connections (tenant_id, user_id, provider, email, refresh_token_enc) VALUES ($1, $2, 'gmail', 'builder@gmail.example', $3)`,
      [owner.tenantId, owner.userId, seal('refresh-1', `mail:${owner.tenantId}:${owner.userId}`)]);
    let ok = false;
    const sent = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
      if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 'short-lived' }));
      if (!ok) return new Response('{}', { status: 400 });
      sent.push(Buffer.from(JSON.parse(options.body).raw, 'base64url').toString());
      return new Response(JSON.stringify({ id: 'm1', threadId: 't1' }));
    }));
    const { id } = await plan();
    const email = { to: 'desk@cityhire.example', subject: 'Hire request', body: 'Is it free?' };
    expect((await owner.post(`/hires/${id}/send`, email)).status).toBe(502);
    expect((await owner.get(`/hires/${id}`)).body.hire).toMatchObject({ status: 'draft', askedAt: null });
    ok = true;
    const both = await Promise.all([owner.post(`/hires/${id}/send`, email), owner.post(`/hires/${id}/send`, email)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(sent).toHaveLength(1);
    expect((await owner.get(`/hires/${id}`)).body.hire).toMatchObject({ status: 'requested', askedEmail: email.to });
  });

  it('reminds the office once on the last day', async () => {
    const id = await booked({ machine: 'Scissor lift' });
    await query(`UPDATE hires SET first_day = '2027-03-01', last_day = '2027-03-05' WHERE id = $1`, [id]);
    const run = async (date) => (await runAssetJobs({ now: new Date(`${date}T09:00:00+10:00`), tenantId: owner.tenantId })).hireReminders;
    expect(await run('2027-03-04')).toBe(0);
    expect(await run('2027-03-05')).toBe(1);
    expect(await run('2027-03-06')).toBe(0);
    expect((await owner.get('/notifications')).body.items[0]).toMatchObject({ title: 'Scissor lift has to go back', link: `/hires/${id}` });
  });

  it('checks the choices, and is closed to other businesses and people on site', async () => {
    const stranger = as(await signedIn(app, request));
    const id = (await plan()).id;
    expect((await stranger.get(`/hires/${id}`)).status).toBe(404);
    expect(Object.keys((await stranger.post('/hires', body)).body.error.fields)).toEqual(['supplierId']);
    expect(Object.keys((await owner.post('/hires', { ...body, lastDay: day(1) })).body.error.fields)).toEqual(['lastDay']);
    expect((await as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' })).get('/hires')).status).toBe(403);
  });
});
