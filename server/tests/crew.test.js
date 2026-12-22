// Crew clock-in (3.4): a supervisor sees their own sites, and clocks workers in or out with a reason
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), delete: send('delete') };
};
const ago = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
let tenantId; let owner; let supervisor; let worker; let siteA; let siteB;
const CREW = '/time-entries/crew';
const reason = 'Phone was flat';

const clockIn = (body = {}, who = supervisor) => as(who).post(CREW, { projectId: siteA, userId: worker.userId, arrivedAt: ago(0), reason, ...body });
const clockOut = (id, body = {}, who = supervisor) => as(who).post(`${CREW}/${id}/clock-out`, { leftAt: ago(0), breakMinutes: 0, reason, ...body });
const find = (res, site = siteA) => res.body.sites.find((s) => s.id === site).workers.find((w) => w.id === worker.userId);
// Straight into the database, so the tests also pass just after midnight
async function openEntry({ minutes = 0, workDate = todayLocal(), projectId = siteA } = {}) {
  const { rows } = await query(
    `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [tenantId, projectId, worker.userId, workDate, ago(minutes)]);
  return rows[0].id;
}

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  const create = async (name, people) => {
    const { id } = (await as(owner).post('/projects', { name, startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project;
    for (const p of people) await as(owner).post(`/projects/${id}/assignments`, { userId: p.userId });
    return id;
  };
  siteA = await create('12 Wattle St', [supervisor, worker]);
  siteB = await create('Private job', [worker]);
});
beforeEach(() => query('DELETE FROM time_entries WHERE user_id = $1', [worker.userId]));
afterAll(async () => { await pool.end(); });

describe('Crew clock-in', () => {
  it('shows only my own sites, and who is there', async () => {
    const res = await as(supervisor).get(CREW);
    expect(res.body.sites.map((s) => s.name)).toEqual(['12 Wattle St']);
    expect(find(res)).toMatchObject({ open: null, hasDone: false, doneMinutes: 0 });
    await openEntry({ projectId: siteB });
    const elsewhere = await as(supervisor).get(CREW);
    expect(find(elsewhere).open).toEqual({ here: false });
    expect(JSON.stringify(elsewhere.body)).not.toContain('Private job');
  });

  it('clocks a worker in with a reason, tells them, and logs it', async () => {
    const res = await clockIn();
    expect(res.status).toBe(201);
    expect(find(res).open).toMatchObject({ here: true, forgotten: false });
    expect((await clockIn()).body.error.code).toBe('ALREADY_CLOCKED_IN');
    const own = await as(worker).get('/time-entries/mine');
    expect(own.body.open).toMatchObject({ inBy: 'Test supervisor', inReason: reason });
    const { rows } = await query(`SELECT title, body FROM notifications WHERE user_id = $1 AND kind = 'hours'`, [worker.userId]);
    expect(rows[0].title).toMatch(/^Your supervisor clocked you in at/);
    expect(rows[0].body).toContain(reason);
    const log = await as(owner).get('/audit?type=time_entry');
    expect(log.body.items[0].summary).toContain(reason);
  });

  it('fixes a forgotten clock-out with the real time and break', async () => {
    const id = await openEntry({ minutes: 1200, workDate: addDays(todayLocal(), -1) });
    expect(find(await as(supervisor).get(CREW)).open.forgotten).toBe(true);
    const res = await clockOut(id, { leftAt: ago(1200 - 480), breakMinutes: 30 });
    expect(res.status).toBe(200);
    expect(find(res).open).toBeNull();
    const [entry] = (await as(worker).get('/time-entries/mine')).body.entries;
    expect(entry).toMatchObject({ workedMinutes: 450, breakMinutes: 30, outBy: 'Test supervisor', outOnSite: null });
    expect((await clockOut(id)).body.error.code).toBe('NOT_CLOCKED_IN');
  });

  it('refuses times that cannot be right', async () => {
    const field = async (call) => Object.keys((await call).body.error.fields);
    const later = new Date(Date.now() + 600_000).toISOString();
    expect(await field(clockIn({ arrivedAt: later }))).toEqual(['arrivedAt']);
    expect(await field(clockIn({ arrivedAt: ago(3 * 1440) }))).toEqual(['arrivedAt']);
    expect(await field(clockIn({ reason: ' ' }))).toEqual(['reason']);
    const id = await openEntry({ minutes: 60 });
    expect(await field(clockOut(id, { leftAt: later }))).toEqual(['leftAt']);
    expect(await field(clockOut(id, { leftAt: ago(90) }))).toEqual(['leftAt']);
    expect(await field(clockOut(id, { breakMinutes: 90 }))).toEqual(['breakMinutes']);
  });

  it('refuses an arrival inside hours that are already counted', async () => {
    const id = await openEntry({ minutes: 60 });
    // Left a moment from now, so any arrival up to now overlaps
    await query(`UPDATE time_entries SET clocked_out_at = now() + interval '1 minute' WHERE id = $1`, [id]);
    expect((await clockIn()).body.error.fields).toHaveProperty('arrivedAt');
  });

  it('stays inside my sites and my business', async () => {
    expect((await clockIn({ projectId: siteB })).status).toBe(404);
    expect((await clockOut(await openEntry({ projectId: siteB }))).status).toBe(404);
    await query('DELETE FROM time_entries WHERE user_id = $1', [worker.userId]);
    // Not even their own hours: a supervisor uses the GPS clock like everyone else
    expect((await clockIn({ userId: supervisor.userId })).status).toBe(404);
    const other = await signedIn(app, request, { role: 'supervisor' });
    expect((await clockIn({}, other)).status).toBe(404);
    expect((await clockOut(await openEntry(), {}, other)).status).toBe(404);
    expect((await as(worker).get(CREW)).status).toBe(403);
    expect((await clockIn({}, worker)).status).toBe(403);
    expect((await as(supervisor).get('/time-entries/mine')).body.sites.map((s) => s.name)).toEqual(['12 Wattle St']);
  });

  it('still shows someone on the clock after they leave the team', async () => {
    const id = await openEntry({ minutes: 60 });
    await as(owner).delete(`/projects/${siteA}/assignments/${worker.userId}`);
    expect(find(await as(supervisor).get(CREW)).open.id).toBe(id);
    expect((await clockOut(id)).status).toBe(200);
    await as(owner).post(`/projects/${siteA}/assignments`, { userId: worker.userId });
  });
});
