// Payroll reminders (F9): each is given once, to the office, on a weekday during the day
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addBusinessDays } from '../src/lib/dates.js';
import { runPayrollJobs } from '../src/jobs/payrollJobs.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
let tenantId; let owner; let worker; let projectId;
// 9 am in Brisbane. 7 December 2026 is a Monday.
const run = (day, time = '09:00') => runPayrollJobs({ now: new Date(`${day}T${time}:00+10:00`), tenantId }).then((r) => r.payrollReminders);
const told = async () => (await query(`SELECT title, body, link FROM notifications WHERE user_id = $1 AND kind = 'payroll_reminder' ORDER BY created_at`, [owner.userId])).rows;
const worked = (day, approved = true) => query(
  `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, approved_at, approved_by)
   VALUES ($1, $2, $3, $4::date, $4::date + time '07:00', $4::date + time '15:00', $5, $6)`, [tenantId, projectId, worker.userId, day, approved ? new Date() : null, approved ? owner.userId : null]);
const rostered = (day) => query(`INSERT INTO roster_shifts (tenant_id, project_id, user_id, work_date, starts_at, ends_at, created_by) VALUES ($1, $2, $3, $4, '07:00', '15:00', $5)`, [tenantId, projectId, worker.userId, day, owner.userId]);
// A finalised run of 23 to 29 November, paid on Tuesday 1 December
async function paidRun() {
  const { rows: [{ id }] } = await query(
    `INSERT INTO pay_runs (tenant_id, run_number, first_day, weeks, pay_on, status, finalised_at, finalised_by, created_by) VALUES ($1, 1, '2026-11-23', 1, '2026-12-01', 'finalised', now(), $2, $2) RETURNING id`, [tenantId, owner.userId]);
  await query(
    `INSERT INTO payslips (tenant_id, pay_run_id, user_id, worker_name, employer_name, tax_scale, gross, tax, net, super_rate, super_amount) VALUES ($1, $2, $3, 'W', 'E', 'threshold', 1000, 137, 863, 12, 120)`, [tenantId, id, worker.userId]);
  return id;
}

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
});
beforeEach(async () => {
  for (const table of ['time_entries', 'roster_shifts', 'payslips', 'pay_runs', 'payroll_reminders', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
});
afterAll(async () => { await pool.end(); });

describe('Payroll reminders', () => {
  it('counts business days over a weekend', () => {
    expect(addBusinessDays('2026-12-01', 7)).toBe('2026-12-10');
    expect(addBusinessDays('2026-12-04', 1)).toBe('2026-12-07');
  });

  it('asks once to check last week’s timesheets, never at night or at the weekend', async () => {
    await worked('2026-12-02', false);
    expect(await run('2026-12-07', '07:30')).toBe(0);
    expect(await run('2026-12-12')).toBe(0);
    expect((await Promise.all([run('2026-12-07'), run('2026-12-07')])).sort()).toEqual([0, 1]);
    expect(await run('2026-12-08')).toBe(0);
    expect(await told()).toEqual([{ title: 'Check last week’s timesheets', body: '1 person has hours to approve.', link: '/timesheets?week=2026-11-30' }]);
  });

  it('names people who were rostered but have no hours', async () => {
    await rostered('2026-12-02');
    await run('2026-12-07');
    expect((await told())[0].body).toBe('Rostered but no hours: Test employee.');
  });

  it('says when the next pay run is due, in the rhythm of the last one', async () => {
    await query('UPDATE pay_runs SET super_paid_on = pay_on WHERE id = $1', [await paidRun()]);
    // Nobody worked in the next week
    expect(await run('2026-12-07')).toBe(0);
    await worked('2026-12-02');
    expect(await run('2026-12-04')).toBe(0);
    expect(await run('2026-12-07')).toBe(1);
    expect(await run('2026-12-08')).toBe(0);
    expect(await told()).toEqual([{ title: 'Time for the next pay run', body: 'Monday 30 November 2026 to Sunday 6 December 2026. Payday: Tuesday 8 December 2026.', link: '/payroll' }]);
  });

  it('reminds of super before it is due and once more when it is late', async () => {
    const id = await paidRun();
    expect(await run('2026-12-04')).toBe(0);
    expect(await run('2026-12-07')).toBe(1);
    expect(await run('2026-12-10')).toBe(0);
    expect(await run('2026-12-11')).toBe(1);
    expect((await told()).map((t) => [t.title, t.link])).toEqual([['Pay the super of PAY-0001', `/payroll/${id}`], ['Super of PAY-0001 is late', `/payroll/${id}`]]);
  });

  it('stops when the super is marked as paid', async () => {
    const id = await paidRun();
    expect((await as(owner).put(`/pay-runs/${id}/super`, { paidOn: '2026-11-01' })).body.error.fields.paidOn).toBeTruthy();
    const { body } = await as(owner).put(`/pay-runs/${id}/super`, { paidOn: '2026-12-02' });
    expect(body.payRun).toMatchObject({ superPaidOn: '2026-12-02', superDueOn: '2026-12-10' });
    expect(await run('2026-12-11')).toBe(0);
    expect((await as(owner).put(`/pay-runs/${id}/super`, { paidOn: null })).body.payRun.superPaidOn).toBeNull();
    expect((await as(worker).put(`/pay-runs/${id}/super`, { paidOn: null })).status).toBe(403);
  });
});
