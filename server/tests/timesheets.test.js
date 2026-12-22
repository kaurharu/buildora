// Timesheets (F3, F6): the office corrects a week with reasons, then approves exactly what it saw
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
// Last week, so every time is in the past. 7:00 in Brisbane is 21:00 UTC the day before.
const week = addDays(weekStart(todayLocal()), -7);
const at = (day, time) => new Date(`${addDays(week, day)}T${time}:00+10:00`).toISOString();
const reason = 'Forgot to clock in';
let tenantId; let owner; let worker; let projectId; let url;
const visit = (day, extra = {}) => ({ projectId, clockedInAt: at(day, '07:00'), clockedOutAt: at(day, '15:00'), breakMinutes: 30, reason, ...extra });
const add = (day, extra) => as(owner).post(`${url}/entries`, visit(day, extra));
const approve = (minutes) => as(owner).post(`${url}/approve`, { week, minutes });
const fieldsOf = (res) => Object.keys(res.body.error.fields);

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  url = `/timesheets/${worker.userId}`;
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
});
beforeEach(() => query('DELETE FROM time_entries WHERE tenant_id = $1', [tenantId]));
afterAll(async () => { await pool.end(); });

describe('Timesheets', () => {
  it('starts every week on Monday', () => {
    expect(['2026-12-21', '2026-12-23', '2026-12-27', '2026-12-28'].map(weekStart)).toEqual(['2026-12-21', '2026-12-21', '2026-12-21', '2026-12-28']);
  });

  it('adds hours with a reason, and shows them in the week', async () => {
    const res = await add(0);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ weekStart: week, totalMinutes: 450 });
    expect(res.body.entries[0]).toMatchObject({ workDate: week, workedMinutes: 450, inBy: 'Test owner', inReason: reason, approved: false });
    const list = await as(owner).get(`/timesheets?week=${week}`);
    expect(list.body.items).toEqual([expect.objectContaining({ id: worker.userId, totalMinutes: 450, toApprove: 1, openCount: 0 })]);
    // From this week you can still see that an earlier week waits
    expect((await as(owner).get('/timesheets')).body.earlier).toEqual({ people: 1, week });
  });

  it('approves the total that was on screen, and nothing else', async () => {
    await add(0);
    await add(1);
    expect((await approve(450)).body.error.code).toBe('HOURS_CHANGED');
    const res = await approve(900);
    expect(res.body.entries.every((e) => e.approved)).toBe(true);
    expect((await approve(0)).body.error.code).toBe('NOTHING_TO_APPROVE');
    const mine = await as(worker).get(`/timesheets/mine?week=${week}`);
    expect(mine.body).toMatchObject({ totalMinutes: 900 });
    expect(mine.body.entries[0].approved).toBe(true);
    const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 1`, [worker.userId]);
    expect(rows[0].title).toBe('Your hours were approved: 15 h 0 min');
  });

  it('locks approved hours until the approval is undone', async () => {
    const { id } = (await add(0)).body.entries[0];
    await approve(450);
    expect((await as(owner).put(`${url}/entries/${id}`, visit(0))).body.error.code).toBe('ALREADY_APPROVED');
    expect((await as(owner).post(`${url}/entries/${id}/remove`, { reason })).body.error.code).toBe('ALREADY_APPROVED');
    const undone = await as(owner).post(`${url}/undo-approval`, { week });
    expect(undone.body.entries[0].approved).toBe(false);
    expect((await as(owner).put(`${url}/entries/${id}`, visit(0, { breakMinutes: 60 }))).body.totalMinutes).toBe(420);
  });

  it('changes and removes an entry, and the activity log keeps the old times', async () => {
    const { id } = (await add(0)).body.entries[0];
    const changed = await as(owner).put(`${url}/entries/${id}`, visit(2, { clockedOutAt: at(2, '16:00'), reason: 'Stayed for the pour' }));
    expect(changed.body.entries[0]).toMatchObject({ workDate: addDays(week, 2), workedMinutes: 510, editedBy: 'Test owner', editReason: 'Stayed for the pour' });
    const removed = await as(owner).post(`${url}/entries/${id}/remove`, { reason: 'Entered twice' });
    expect(removed.body.entries).toEqual([]);
    const [last, before] = (await as(owner).get('/audit?type=time_entry')).body.items;
    expect(last).toMatchObject({ action: 'delete', summary: expect.stringContaining('Entered twice') });
    expect(before.before.end).toBe(at(0, '15:00'));
  });

  it('clocks out someone who is still on the clock', async () => {
    const { rows } = await query(
      `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [tenantId, projectId, worker.userId, week, at(0, '07:00')]);
    expect((await approve(0)).body.error.code).toBe('NOTHING_TO_APPROVE');
    const res = await as(owner).put(`${url}/entries/${rows[0].id}`, visit(0));
    expect(res.body.entries[0]).toMatchObject({ workedMinutes: 450, outBy: 'Test owner' });
  });

  it('refuses times that cannot be right', async () => {
    await add(0);
    expect(fieldsOf(await add(0, { clockedInAt: at(0, '14:00'), clockedOutAt: at(0, '18:00') }))).toEqual(['clockedInAt']);
    expect((await add(0, { clockedInAt: at(0, '15:00'), clockedOutAt: at(0, '18:00') })).status).toBe(201);
    expect(fieldsOf(await add(1, { clockedOutAt: at(1, '06:00') }))).toEqual(['clockedOutAt']);
    expect(fieldsOf(await add(1, { clockedOutAt: at(3, '06:00') }))).toEqual(['clockedOutAt']);
    expect(fieldsOf(await add(1, { breakMinutes: 240, clockedOutAt: at(1, '10:00') }))).toEqual(['breakMinutes']);
    expect(fieldsOf(await add(20))).toEqual(['clockedOutAt']);
    expect(fieldsOf(await add(-120))).toEqual(['clockedInAt']);
    expect(fieldsOf(await add(1, { reason: '' }))).toEqual(['reason']);
  });

  it('is for the office, and only for its own business', async () => {
    const supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
    for (const who of [worker, supervisor]) {
      expect((await as(who).get('/timesheets')).status).toBe(403);
      expect((await as(who).post(`${url}/approve`, { week, minutes: 0 })).status).toBe(403);
    }
    const other = await signedIn(app, request);
    expect((await as(other).get(url)).status).toBe(404);
    expect((await as(other).post(`${url}/entries`, visit(0))).status).toBe(404);
    const theirs = (await as(other).post('/projects', { name: 'Theirs', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
    expect(fieldsOf(await add(0, { projectId: theirs }))).toEqual(['projectId']);
  });
});
