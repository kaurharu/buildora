// Clock in and out with GPS (F1): only inside the site's area, only once at a time
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { distanceM } from '../src/lib/geo.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), patch: send('patch'), delete: send('delete') };
};
const PIN = { latitude: -27.4598, longitude: 152.9988 };
// One degree of latitude is about 111 km, so this moves north by that many metres
const north = (metres, accuracy = 10) => ({ latitude: PIN.latitude + metres / 111_195, longitude: PIN.longitude, accuracy });
const dates = { startDate: '2026-11-01', targetEndDate: '2027-08-30' };

let owner; let worker; let projectId; let noPinId;
const clockIn = (location, id = projectId, who = worker) => as(who).post('/time-entries/clock-in', { projectId: id, location });
const clockOut = (body = {}) => as(worker).post('/time-entries/clock-out', { breakMinutes: 0, ...body });
const arrivedMinutesAgo = (minutes) =>
  query(`UPDATE time_entries SET clocked_in_at = now() - make_interval(mins => $2) WHERE user_id = $1 AND clocked_out_at IS NULL`, [worker.userId, minutes]);

beforeAll(async () => {
  const tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  const create = async (body) => {
    const { id } = (await as(owner).post('/projects', { ...dates, ...body })).body.project;
    await as(owner).post(`/projects/${id}/assignments`, { userId: worker.userId });
    return id;
  };
  projectId = await create({ name: '12 Wattle St', ...PIN });
  noPinId = await create({ name: 'No pin yet' });
});
beforeEach(() => query('DELETE FROM time_entries WHERE user_id = $1', [worker.userId]));
afterAll(async () => { await pool.end(); });

describe('Clock in and out', () => {
  it('measures metres between two points', () => {
    expect(distanceM(PIN, PIN)).toBe(0);
    expect(Math.abs(distanceM(PIN, north(500)) - 500)).toBeLessThanOrEqual(1);
  });

  it('clocks in on site, and out with the break taken off', async () => {
    const started = await clockIn(north(40));
    expect(started.status).toBe(201);
    expect(started.body.open).toMatchObject({ projectId, projectName: '12 Wattle St', clockedOutAt: null });
    await arrivedMinutesAgo(480);
    const { status, body } = await clockOut({ breakMinutes: 30, location: north(20) });
    expect(status).toBe(200);
    expect(body.open).toBeNull();
    expect(body.entries[0]).toMatchObject({ workedMinutes: 450, breakMinutes: 30, outOnSite: true });
    expect(body.weekMinutes).toBe(450);
  });

  it('refuses outside the area, and says how far away you are', async () => {
    const { status, body } = await clockIn(north(600));
    expect(status).toBe(422);
    expect(body.error.code).toBe('OUTSIDE_SITE');
    expect(body.error.message).toMatch(/You are (599|600|601) m from 12 Wattle St/);
    // 180 m away with GPS that is only exact to 40 m: could well be inside the 150 m
    expect((await clockIn(north(180, 5))).status).toBe(422);
    expect((await clockIn(north(180, 40))).status).toBe(201);
  });

  it('refuses a location that is too rough to prove anything', async () => {
    expect((await clockIn(north(0, 3000))).body.error.code).toBe('LOCATION_NOT_EXACT');
  });

  it('uses the size of area that the builder set for the project', async () => {
    const set = (geofenceM) => as(owner).patch(`/projects/${projectId}`, { geofenceM });
    expect((await set(20)).body.error.fields).toHaveProperty('geofenceM');
    expect((await set(700)).body.project.geofenceM).toBe(700);
    expect((await clockIn(north(600))).status).toBe(201);
    await set(150);
  });

  it('needs the site on the map, and the worker on the site', async () => {
    expect((await clockIn(north(0), noPinId)).body.error.code).toBe('SITE_HAS_NO_LOCATION');
    const notOnSite = await signedIn(app, request, { tenantId: owner.tenantId, role: 'employee', employeeType: 'abn' });
    expect((await clockIn(north(0), projectId, notOnSite)).status).toBe(404);
    const stranger = await signedIn(app, request, { role: 'employee', employeeType: 'tfn' });
    expect((await clockIn(north(0), projectId, stranger)).status).toBe(404);
  });

  it('starts one entry only, even with a double tap', async () => {
    const both = await Promise.all([clockIn(north(0)), clockIn(north(0))]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await clockOut()).status).toBe(200);
    expect((await clockOut()).body.error.code).toBe('NOT_CLOCKED_IN');
  });

  it('always lets you clock out, and marks where it happened', async () => {
    await clockIn(north(0));
    expect((await clockOut({ location: north(5000) })).body.entries[0].outOnSite).toBe(false);
    await clockIn(north(0));
    expect((await clockOut({ location: null })).body.entries[0].outOnSite).toBeNull();
  });

  it('refuses a break longer than the visit', async () => {
    await clockIn(north(0));
    await arrivedMinutesAgo(20);
    expect((await clockOut({ breakMinutes: 30 })).body.error.fields).toHaveProperty('breakMinutes');
  });

  it('keeps a project that has hours, and is not for the office', async () => {
    await clockIn(north(0));
    expect((await as(owner).delete(`/projects/${projectId}`)).body.error.code).toBe('PROJECT_HAS_HOURS');
    expect((await as(owner).get('/time-entries/mine')).status).toBe(403);
  });
});

describe('Taps that waited for internet', () => {
  const id = () => crypto.randomUUID();
  const at = (e, key) => Math.round((Date.now() - new Date(e[key])) / 60_000);

  it('keeps the real times, marks them, and counts a tap that arrives twice once', async () => {
    const tapIn = { projectId, location: north(10), requestId: id(), secondsAgo: 8 * 3600 };
    const tapOut = { breakMinutes: 30, requestId: id(), secondsAgo: 1800 };
    for (const n of [1, 2]) expect((await as(worker).post('/time-entries/clock-in', tapIn)).status, `try ${n}`).toBe(201);
    for (const n of [1, 2]) expect((await as(worker).post('/time-entries/clock-out', tapOut)).status, `try ${n}`).toBe(200);
    expect((await as(worker).post('/time-entries/clock-in', tapIn)).body.open).toBeNull(); // a very late copy starts nothing new
    const { open, entries } = (await as(worker).get('/time-entries/mine')).body;
    expect(open).toBeNull();
    expect(entries).toHaveLength(1);
    expect(at(entries[0], 'clockedInAt')).toBe(480);
    expect(at(entries[0], 'clockedOutAt')).toBe(30);
    expect(entries[0].inSentAt).not.toBeNull();
    expect(entries[0].outSentAt).not.toBeNull();
  });

  it('does not mark a tap that came straight away', async () => {
    expect((await as(worker).post('/time-entries/clock-in', { projectId, location: north(10), requestId: id() })).body.open.inSentAt).toBeNull();
  });

  it('keeps the same rules: on site, no overlap, not older than a week', async () => {
    const tap = (extra) => as(worker).post('/time-entries/clock-in', { projectId, location: north(10), requestId: id(), ...extra });
    expect((await tap({ location: north(900), secondsAgo: 3600 })).body.error.code).toBe('OUTSIDE_SITE');
    expect((await tap({ secondsAgo: 8 * 86_400 })).status).toBe(400);
    await tap({ secondsAgo: 7200 });
    expect((await as(worker).post('/time-entries/clock-out', { breakMinutes: 0, requestId: id(), secondsAgo: 10_000 })).body.error.code).toBe('NOT_CLOCKED_IN');
    await as(worker).post('/time-entries/clock-out', { breakMinutes: 0, requestId: id(), secondsAgo: 3600 });
    expect((await tap({ secondsAgo: 5400 })).body.error.code).toBe('HOURS_OVERLAP');
    expect((await tap({ secondsAgo: 3610 })).status).toBe(201); // a few seconds are only the time of sending
  });
});
