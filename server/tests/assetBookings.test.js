// Asset bookings (G1): one machine, one project a day
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { signedIn } from './helpers.js';

const URL = '/api/v1/assets';
const day = (n) => addDays(todayLocal(), n);
const as = (who) => {
  const auth = (r) => r.set('Authorization', `Bearer ${who.token}`);
  return { ...who, get: (url) => auth(request(app).get(url)), post: (url, body) => auth(request(app).post(url)).send(body), del: (url) => auth(request(app).delete(url)) };
};
const newProject = async (who, name) => (await who.post('/api/v1/projects', { name, startDate: '2026-01-05', targetEndDate: '2029-11-30' })).body.project.id;
const newAsset = async (who, name) => (await who.post(URL, { name, category: 'machine' })).body.asset.id;

let owner;
let wattle;
let ridge;
beforeAll(async () => {
  owner = as(await signedIn(app, request));
  wattle = await newProject(owner, '12 Wattle St');
  ridge = await newProject(owner, 'Lot 9 Ridge Rd');
});
afterAll(async () => {
  await pool.end();
});

describe('Asset bookings (G1)', () => {
  it('books a machine, refuses a shared day and says who has it', async () => {
    const id = await newAsset(owner, 'Mini excavator');
    const first = await owner.post(`${URL}/${id}/bookings`, { projectId: wattle, firstDay: day(0), lastDay: day(3) });
    expect(first.status).toBe(201);
    expect(first.body.bookings).toMatchObject([{ projectName: '12 Wattle St', firstDay: day(0), lastDay: day(3) }]);
    const clash = await owner.post(`${URL}/${id}/bookings`, { projectId: ridge, firstDay: day(3), lastDay: day(5) });
    expect(clash.status).toBe(409);
    expect(clash.body.error.message).toContain('Already booked for 12 Wattle St');
    expect((await owner.post(`${URL}/${id}/bookings`, { projectId: ridge, firstDay: day(4), lastDay: day(5) })).status).toBe(201);
    const [listed] = (await owner.get(`${URL}?q=mini`)).body.items;
    expect(listed.bookedFor).toEqual({ projectName: '12 Wattle St', until: day(3) });
  });

  it('gives a machine to only one of two people who save at the same moment', async () => {
    const id = await newAsset(owner, 'Scissor lift');
    const body = (projectId) => ({ projectId, firstDay: day(1), lastDay: day(2) });
    const both = await Promise.all([owner.post(`${URL}/${id}/bookings`, body(wattle)), owner.post(`${URL}/${id}/bookings`, body(ridge))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('checks the days and the project', async () => {
    const id = await newAsset(owner, 'Trailer');
    const fields = async (body) => Object.keys((await owner.post(`${URL}/${id}/bookings`, body)).body.error.fields);
    expect(await fields({ projectId: wattle, firstDay: day(2), lastDay: day(1) })).toEqual(['lastDay']);
    expect(await fields({ projectId: wattle, firstDay: day(-1), lastDay: day(1) })).toEqual(['firstDay']);
    const stranger = as(await signedIn(app, request));
    const theirs = await newProject(stranger, 'Not yours');
    expect(await fields({ projectId: theirs, firstDay: day(0), lastDay: day(1) })).toEqual(['projectId']);
    expect((await stranger.get(`${URL}/${id}/bookings`)).status).toBe(404);
  });

  it('removes a booking that has not started, and ends a running one today', async () => {
    const id = await newAsset(owner, 'Generator');
    const later = (await owner.post(`${URL}/${id}/bookings`, { projectId: wattle, firstDay: day(5), lastDay: day(6) })).body.bookings[0];
    expect((await owner.post(`${URL}/${id}/archive`)).body.error.code).toBe('ASSET_BOOKED');
    expect((await as(await signedIn(app, request)).del(`${URL}/bookings/${later.id}`)).status).toBe(404);
    expect((await owner.del(`${URL}/bookings/${later.id}`)).body.bookings).toEqual([]);
    const { rows: [running] } = await query(
      `INSERT INTO asset_bookings (tenant_id, asset_id, project_id, first_day, last_day, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [owner.tenantId, id, wattle, day(-2), day(2), owner.userId],
    );
    expect((await owner.del(`${URL}/bookings/${running.id}`)).body.bookings).toMatchObject([{ firstDay: day(-2), lastDay: day(0) }]);
    expect((await owner.post(`${URL}/${id}/bookings`, { projectId: ridge, firstDay: day(1), lastDay: day(1) })).status).toBe(201);
  });

  it('shows the plan of a week, also for a booking that began before it', async () => {
    const id = await newAsset(owner, 'Roller');
    await owner.post(`${URL}/${id}/bookings`, { projectId: ridge, firstDay: day(0), lastDay: day(14) });
    const week = weekStart(day(7));
    const plan = (await owner.get(`${URL}/bookings?week=${week}`)).body;
    expect(plan.weekStart).toBe(week);
    expect(plan.bookings.filter((b) => b.assetId === id)).toHaveLength(1);
    expect(plan.assets.map((a) => a.name)).toContain('Trailer');
    expect((await as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'employee' })).get(`${URL}/bookings`)).status).toBe(403);
  });
});
