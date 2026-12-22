// Roster (3.5): one person is never planned twice at the same time, and hears about it once
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), delete: send('delete') };
};
// Next week, so every day is still to come
const week = addDays(weekStart(todayLocal()), 7);
const day = (n) => addDays(week, n);
let tenantId; let owner; let worker; let projectId;
const add = (body = {}) => as(owner).post('/roster', { userId: worker.userId, projectId, days: [day(0)], startsAt: '07:00', endsAt: '15:30', ...body });
const project = async (name) => (await as(owner).post('/projects', { name, startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  projectId = await project('12 Wattle St');
});
beforeEach(async () => {
  await query('DELETE FROM roster_shifts WHERE tenant_id = $1', [tenantId]);
  await query('DELETE FROM notifications WHERE tenant_id = $1', [tenantId]);
});
afterAll(async () => { await pool.end(); });

describe('Roster', () => {
  it('plans several days at once, with one notification, and joins the team', async () => {
    const res = await add({ days: [day(2), day(0), day(1)], note: 'Bring the long ladder' });
    expect(res.status).toBe(201);
    expect(res.body.shifts.map((s) => s.day)).toEqual([day(0), day(1), day(2)]);
    expect(res.body.shifts[0]).toMatchObject({ projectName: '12 Wattle St', startsAt: '07:00', endsAt: '15:30', note: 'Bring the long ladder' });
    const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1`, [worker.userId]);
    expect(rows).toEqual([{ title: 'You are rostered on 12 Wattle St' }]);
    expect((await as(worker).get('/time-entries/mine')).body.sites.map((s) => s.name)).toEqual(['12 Wattle St']);
    expect((await as(worker).get('/roster/mine')).body.shifts).toHaveLength(3);
  });

  it('refuses the same person at the same time, and then saves none of the days', async () => {
    await add({ days: [day(1)] });
    const res = await add({ days: [day(0), day(1)], startsAt: '15:00', endsAt: '18:00' });
    expect(res.body.error.code).toBe('ALREADY_ROSTERED');
    expect((await as(owner).get(`/roster?week=${week}`)).body.shifts).toHaveLength(1);
    // Straight after the first shift is fine
    expect((await add({ days: [day(1)], startsAt: '15:30', endsAt: '18:00' })).status).toBe(201);
  });

  it('never plans someone twice when two people save at once', async () => {
    const both = await Promise.all([add(), add()]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('copies the week before, and leaves out what does not fit', async () => {
    const closedId = await project('Finished job');
    await add({ days: [day(0), day(1)] });
    await add({ days: [day(3)], projectId: closedId });
    await add({ days: [day(8)] });
    await as(owner).post(`/projects/${closedId}/complete`);
    const res = await as(owner).post('/roster/copy', { week: day(7) });
    expect(res.body).toMatchObject({ copied: 1, skipped: 2 });
    expect(res.body.shifts.map((s) => s.day)).toEqual([day(7), day(8)]);
    expect((await as(owner).post('/roster/copy', { week: day(28) })).body.error.code).toBe('NOTHING_TO_COPY');
  });

  it('removes a shift, but not one from a day that is over', async () => {
    const [shift] = (await add()).body.shifts;
    expect((await as(owner).delete(`/roster/${shift.id}`)).body.shifts).toEqual([]);
    const { rows } = await query(
      `INSERT INTO roster_shifts (tenant_id, user_id, project_id, work_date, starts_at, ends_at) VALUES ($1, $2, $3, $4, '07:00', '15:00') RETURNING id`,
      [tenantId, worker.userId, projectId, addDays(todayLocal(), -1)]);
    expect((await as(owner).delete(`/roster/${rows[0].id}`)).body.error.code).toBe('SHIFT_PAST');
  });

  it('shows a message on each wrong field', async () => {
    const fields = async (body) => Object.keys((await add(body)).body.error.fields);
    expect(await fields({ days: [] })).toEqual(['days']);
    expect(await fields({ days: [addDays(todayLocal(), -1)] })).toEqual(['days']);
    expect(await fields({ startsAt: '15:30', endsAt: '07:00' })).toEqual(['endsAt']);
    expect(await fields({ userId: owner.userId })).toEqual(['userId']);
  });

  it('is planned by the office only, inside its own business', async () => {
    const [shift] = (await add()).body.shifts;
    expect((await as(worker).get('/roster')).status).toBe(403);
    expect((await as(worker).delete(`/roster/${shift.id}`)).status).toBe(403);
    const other = await signedIn(app, request);
    expect((await as(other).get(`/roster?week=${week}`)).body.shifts).toEqual([]);
    expect((await as(other).delete(`/roster/${shift.id}`)).status).toBe(404);
    expect((await as(other).post('/roster', { userId: worker.userId, projectId, days: [day(4)], startsAt: '07:00', endsAt: '15:00' })).status).toBe(400);
  });

  it('tells the supervisor who is expected on site today', async () => {
    const supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
    await as(owner).post(`/projects/${projectId}/assignments`, { userId: supervisor.userId });
    await add({ days: [todayLocal()], startsAt: '06:30' });
    const [site] = (await as(supervisor).get('/time-entries/crew')).body.sites;
    expect(site.workers.find((w) => w.id === worker.userId).rosteredAt).toBe('06:30');
  });
});
