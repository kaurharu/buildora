// Leave (F2): requests, answers and balances that are added up from approved hours
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { splitOverDays } from '../src/modules/leave/leave.service.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
const nextWeek = addDays(weekStart(todayLocal()), 7);
const lastWeek = addDays(weekStart(todayLocal()), -7);
let tenantId; let owner; let worker; let contractor; let projectId;
const ask = (body = {}, who = worker) => as(who).post('/leave', { type: 'annual', firstDay: nextWeek, lastDay: addDays(nextWeek, 4), hours: '38', ...body });
const setBasis = (employmentBasis) => as(owner).put(`/employees/${worker.userId}`, { jobTitle: 'Carpenter', startedOn: '', employmentBasis, jobReady: false });
const balance = async () => (await as(worker).get('/leave/mine')).body.balance;
// Approved hours straight into the database: one entry a day, from 7:00 in Brisbane
const worked = (day, hours) => query(
  `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, approved_at, approved_by)
   VALUES ($1, $2, $3, $4::date, $4::date + time '07:00', $4::date + time '07:00' + make_interval(hours => $5), now(), $6)`,
  [tenantId, projectId, worker.userId, day, hours, owner.userId]);

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  contractor = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
});
beforeEach(async () => {
  for (const table of ['leave_requests', 'time_entries', 'roster_shifts', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
  await query('UPDATE employee_records SET leave_from = NULL, leave_annual_minutes = 0, leave_personal_minutes = 0 WHERE tenant_id = $1', [tenantId]);
  await setBasis('full_time');
});
afterAll(async () => { await pool.end(); });

describe('Leave', () => {
  it('splits hours over weekdays, without losing a minute', () => {
    // Thursday to Monday: three weekdays
    expect(splitOverDays('2026-12-24', '2026-12-28', 100)).toEqual([{ day: '2026-12-24', minutes: 34 }, { day: '2026-12-25', minutes: 33 }, { day: '2026-12-28', minutes: 33 }]);
    expect(splitOverDays('2026-12-26', '2026-12-26', 60)).toEqual([{ day: '2026-12-26', minutes: 60 }]);
  });

  it('earns leave from ordinary hours: 38 of them give 2.92 hours, and overtime gives nothing', async () => {
    for (let i = 0; i < 5; i += 1) await worked(addDays(lastWeek, i), 10); // 50 hours, 12 of them overtime
    expect(await balance()).toEqual({ from: null, annualMinutes: Math.floor(2280 / 13), personalMinutes: Math.floor(2280 / 26) });
    await query('UPDATE time_entries SET approved_at = NULL, approved_by = NULL WHERE tenant_id = $1', [tenantId]);
    expect((await balance()).annualMinutes).toBe(0);
  });

  it('starts from the balance the owner typed, and counts only what comes after', async () => {
    await worked(lastWeek, 8);
    const url = `/leave/balances/${worker.userId}`;
    const res = await as(owner).put(url, { from: addDays(lastWeek, 1), annualHours: '76', personalHours: '30.5' });
    expect(res.body.balance).toEqual({ from: addDays(lastWeek, 1), annualMinutes: 4560, personalMinutes: 1830 });
    expect((await as(owner).put(url, { from: nextWeek, annualHours: 'x', personalHours: '0' })).status).toBe(400);
    const { body: asked } = await ask();
    expect(asked.balance.annualMinutes).toBe(4560); // asking takes nothing off yet
    await as(owner).post(`/leave/${asked.requests[0].id}/approve`);
    expect((await balance()).annualMinutes).toBe(4560 - 2280);
  });

  it('gives casual staff unpaid leave only, and an ABN worker days off', async () => {
    await setBasis('casual');
    expect((await as(worker).get('/leave/mine')).body).toMatchObject({ types: ['unpaid'], balance: null });
    expect((await ask()).body.error.fields).toHaveProperty('type');
    expect((await ask({ type: 'unpaid', hours: undefined })).status).toBe(201);
    expect((await ask({ type: 'unavailable', hours: undefined }, contractor)).body.requests[0]).toMatchObject({ type: 'unavailable', paidMinutes: 0 });
    expect((await as(owner).put(`/leave/balances/${contractor.userId}`, { from: lastWeek, annualHours: '1', personalHours: '1' })).body.error.code).toBe('NO_PAID_LEAVE');
  });

  it('approving takes the shifts off the roster, and keeps new ones away', async () => {
    const shift = (day) => as(owner).post('/roster', { userId: worker.userId, projectId, days: [day], startsAt: '07:00', endsAt: '15:00' });
    await shift(addDays(nextWeek, 1));
    await shift(addDays(nextWeek, 5));
    const { id } = (await ask()).body.requests[0];
    const [waiting] = (await as(owner).get('/leave')).body.waiting;
    expect(waiting).toMatchObject({ fullName: 'Test employee', shiftCount: 1 });
    expect((await as(owner).post(`/leave/${id}/approve`)).body.upcoming).toHaveLength(1);
    expect((await as(owner).get(`/roster?week=${nextWeek}`)).body.shifts.map((s) => s.day)).toEqual([addDays(nextWeek, 5)]);
    expect((await shift(addDays(nextWeek, 2))).body.error.code).toBe('ON_LEAVE');
    expect((await as(owner).post(`/leave/${id}/approve`)).body.error.code).toBe('ALREADY_DECIDED');
    const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1 AND kind = 'leave'`, [worker.userId]);
    expect(rows).toEqual([{ title: 'Approved: your annual leave' }]);
  });

  it('declines with a reason that the person sees', async () => {
    const { id } = (await ask()).body.requests[0];
    expect((await as(owner).post(`/leave/${id}/decline`, { reason: '' })).body.error.fields).toHaveProperty('reason');
    await as(owner).post(`/leave/${id}/decline`, { reason: 'We pour the slab that week' });
    expect((await as(worker).get('/leave/mine')).body.requests[0]).toMatchObject({ status: 'declined', declineReason: 'We pour the slab that week', canCancel: false });
  });

  it('refuses the same days twice, until the first request is cancelled', async () => {
    const { id } = (await ask()).body.requests[0];
    expect((await ask({ firstDay: addDays(nextWeek, 4), lastDay: addDays(nextWeek, 8), hours: '20' })).body.error.code).toBe('LEAVE_OVERLAPS');
    expect((await as(worker).post(`/leave/${id}/cancel`)).body.requests[0].status).toBe('cancelled');
    expect((await ask()).status).toBe(201);
  });

  it('lets only the office cancel leave that has started', async () => {
    const { id } = (await ask({ firstDay: todayLocal(), lastDay: addDays(todayLocal(), 1), hours: '8' })).body.requests[0];
    await as(owner).post(`/leave/${id}/approve`);
    expect((await as(worker).post(`/leave/${id}/cancel`)).body.error.code).toBe('LEAVE_STARTED');
    expect((await as(owner).post(`/leave/${id}/cancel`)).status).toBe(200);
  });

  it('shows a message on each wrong field', async () => {
    const fields = async (body) => Object.keys((await ask(body)).body.error.fields);
    expect(await fields({ lastDay: addDays(nextWeek, -1) })).toEqual(['lastDay']);
    expect(await fields({ hours: '' })).toEqual(['hours']);
    expect(await fields({ hours: '90' })).toEqual(['hours']);
    expect(await fields({ firstDay: addDays(todayLocal(), -60) })).toEqual(['firstDay']);
  });

  it('keeps each person and each business to themselves', async () => {
    const { id } = (await ask()).body.requests[0];
    expect((await as(contractor).post(`/leave/${id}/cancel`)).status).toBe(404);
    expect((await as(worker).post(`/leave/${id}/approve`)).status).toBe(403);
    expect((await as(worker).get('/leave')).status).toBe(403);
    const other = await signedIn(app, request);
    expect((await as(other).get('/leave')).body.waiting).toEqual([]);
    for (const action of ['approve', 'cancel']) expect((await as(other).post(`/leave/${id}/${action}`)).status).toBe(404);
    expect((await as(other).get(`/leave/balances/${worker.userId}`)).status).toBe(404);
  });
});
