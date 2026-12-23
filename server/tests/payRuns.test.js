// Pay runs (F6, F10): tax from the ATO's tables, super on top, and nothing paid twice
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { taxOn, yearStart } from '../src/modules/payRuns/tax.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
const today = todayLocal();
const monday = addDays(weekStart(today), -14);
let tenantId; let owner; let worker; let supervisor; let contractor; let projectId;

const worked = (day, hours, { who = worker, approved = true } = {}) => query(
  `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, approved_at, approved_by)
   VALUES ($1, $2, $3, $4::date, $4::date + time '07:00', $4::date + time '07:00' + make_interval(hours => $5), $6, $7)`,
  [tenantId, projectId, who.userId, day, hours, approved ? new Date() : null, approved ? owner.userId : null]);
const setRate = (hourlyRate, from, who = worker) => query('INSERT INTO pay_rates (tenant_id, user_id, hourly_rate, effective_from) VALUES ($1, $2, $3, $4)', [tenantId, who.userId, hourlyRate, from]);
const setTax = (taxScale, extraTax = 0, who = worker) => as(owner).put(`/employees/${who.userId}`, { jobTitle: '', startedOn: '', employmentBasis: 'full_time', jobReady: false, taxScale, extraTax });
const start = (body = {}) => as(owner).post('/pay-runs', { firstDay: monday, weeks: 1, payOn: today, ...body });
const open = async (id) => (await as(owner).get(`/pay-runs/${id}`)).body.payRun;
const finalise = ({ id, totals }) => as(owner).post(`/pay-runs/${id}/finalise`, { gross: totals.gross, net: totals.net });
const approvedLeave = async (day, minutes) => {
  const { rows: [{ id }] } = await query(
    `INSERT INTO leave_requests (tenant_id, user_id, type, first_day, last_day, paid_minutes, status) VALUES ($1, $2, 'annual', $3, $3, $4, 'approved') RETURNING id`, [tenantId, worker.userId, day, minutes]);
  await query('INSERT INTO leave_days (tenant_id, request_id, day, minutes) VALUES ($1, $2, $3, $4)', [tenantId, id, day, minutes]);
  return id;
};

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
  contractor = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
});
beforeEach(async () => {
  for (const table of ['expense_claims', 'time_entries', 'leave_requests', 'payslips', 'pay_runs', 'pay_rates', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
  await setRate('40', '2025-01-01');
  await setTax('threshold');
});
afterAll(async () => { await pool.end(); });

describe('Tax tables', () => {
  let tables;
  beforeAll(async () => {
    const { rows } = await query(`SELECT scale, below::text, a, b FROM tax_scales s WHERE effective_from = '2026-07-01' ORDER BY s.scale, s.below`);
    tables = Map.groupBy(rows, (r) => r.scale);
  });
  const tax = (dollars, weeks, scale) => taxOn(dollars * 100, weeks, scale, tables.get(scale));

  // [weekly pay, without the tax-free threshold, with it], from the ATO's own sample data
  it.each([[361, 64, 0], [370, 66, 1], [514, 92, 23], [538, 100, 27], [672, 143, 60], [721, 159, 68], [865, 205, 94], [1134, 292, 181], [1282, 339, 229],
    [1844, 519, 409], [2245, 647, 537], [2490, 743, 615], [2491, 743, 616], [2596, 784, 649], [3303, 1060, 925], [3653, 1224, 1062]])('matches the ATO for $%i a week', (pay, without, claimed) => {
    expect([tax(pay, 1, 'no_threshold'), tax(pay, 1, 'threshold')]).toEqual([without, claimed]);
  });
  it.each([[740, 132, 2], [1074, 198, 52], [1076, 200, 54], [1344, 286, 120], [1862, 454, 232], [2562, 678, 458], [3688, 1038, 818], [4982, 1486, 1232]])('matches the ATO for $%i in two weeks', (pay, without, claimed) => {
    expect([tax(pay, 2, 'no_threshold'), tax(pay, 2, 'threshold')]).toEqual([without, claimed]);
  });
  it('keeps back 47% without a TFN, and knows the financial year', () => {
    expect(taxOn(100_199, 1, 'no_tfn', tables.get('no_tfn'))).toBe(470);
    expect([yearStart('2026-12-23'), yearStart('2027-06-30'), yearStart('2027-07-01')]).toEqual(['2026-07-01', '2026-07-01', '2027-07-01']);
  });
});

describe('Pay runs', () => {
  it('adds up approved hours and leave at the rate of each day, with tax and super', async () => {
    await setRate('50', addDays(monday, 2));
    await worked(monday, 8); // 320
    await worked(addDays(monday, 2), 8); // 400
    await worked(addDays(monday, 3), 8, { approved: false });
    await approvedLeave(addDays(monday, 4), 480); // 400
    await worked(monday, 8, { who: contractor });
    const { status, body: { payRun } } = await start();
    expect(status).toBe(201);
    expect(payRun).toMatchObject({ number: 'PAY-0001', status: 'draft', unapprovedPeople: 1, olderPeople: 0, oldTable: false, notReady: [] });
    expect(payRun.payslips).toHaveLength(1);
    // 1120: 0.3227 × 1120.99 − 185.1935 = 176.55
    expect(payRun.payslips[0]).toMatchObject({ gross: '1120.00', tax: '177.00', net: '943.00', superAmount: '134.40' });
    expect(payRun.payslips[0].lines.map((l) => [l.label, l.minutes, l.rate, l.amount])).toEqual([['Hours', 480, '40.00', '320.00'], ['Hours', 480, '50.00', '400.00'], ['Annual leave', 480, '50.00', '400.00']]);
  });

  it('leaves out a person without a pay rate or tax setting, and says what is missing', async () => {
    await worked(monday, 8);
    await worked(monday, 8, { who: supervisor });
    const { body: { payRun } } = await start();
    expect(payRun.payslips.map((p) => p.userId)).toEqual([worker.userId]);
    expect(payRun.notReady).toEqual([{ id: supervisor.userId, fullName: 'Test supervisor', missing: ['pay rate', 'tax setting'] }]);
  });

  it('counts extras, with or without super, and extra tax the person asked for', async () => {
    await worked(monday, 10);
    await setTax('threshold', 25);
    const { id } = (await start()).body.payRun;
    await as(owner).post(`/pay-runs/${id}/extras`, { userId: worker.userId, label: 'Bonus', amount: '100', withSuper: true });
    const { body: { payRun } } = await as(owner).post(`/pay-runs/${id}/extras`, { userId: worker.userId, label: 'Tool allowance', amount: '50.50', withSuper: false });
    // 550.50: 0.25 × 550.99 − 108.2135 = 29.53, plus 25
    expect(payRun.payslips[0]).toMatchObject({ gross: '550.50', tax: '55.00', superAmount: '60.00' });
    const extra = payRun.payslips[0].lines.find((l) => l.label === 'Bonus');
    expect((await as(owner).delete(`/pay-runs/${id}/extras/${extra.id}`)).body.payRun.totals.gross).toBe('450.50');
    expect((await as(owner).post(`/pay-runs/${id}/extras`, { userId: contractor.userId, label: 'Bonus', amount: '1', withSuper: true })).body.error.fields.userId).toBeTruthy();
  });

  it('finalises once, fixes the payslips, and locks what was paid', async () => {
    await worked(monday, 8);
    const leaveId = await approvedLeave(addDays(monday, 1), 60);
    const { body: { payRun } } = await start();
    const results = await Promise.all([finalise(payRun), finalise(payRun)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    await query('UPDATE pay_rates SET hourly_rate = 99 WHERE tenant_id = $1', [tenantId]);
    expect(await open(payRun.id)).toMatchObject({ status: 'finalised', finalisedBy: 'Test owner', superRate: 12, totals: { gross: '360.00', tax: '0.00', net: '360.00', superAmount: '43.20' } });
    expect((await as(owner).post(`/timesheets/${worker.userId}/undo-approval`, { week: monday })).body.error.code).toBe('ALREADY_PAID');
    expect((await as(owner).post(`/leave/${leaveId}/cancel`)).body.error.code).toBe('LEAVE_PAID');
    expect((await as(owner).delete(`/pay-runs/${payRun.id}`)).body.error.code).toBe('ALREADY_FINALISED');
    expect((await start()).body.payRun.payslips).toEqual([]);
  });

  it('refuses when the amounts changed since they were on screen, or nobody is paid', async () => {
    const { body: { payRun } } = await start();
    expect((await finalise(payRun)).body.error.code).toBe('NOTHING_TO_PAY');
    await worked(monday, 8);
    expect((await finalise(payRun)).body.error.code).toBe('PAY_CHANGED');
    expect((await open(payRun.id)).status).toBe('draft');
  });

  it('taxes a second run for the same week as one pay, and reopens the last one first', async () => {
    await worked(monday, 20);
    const first = (await start()).body.payRun; // 800: tax 83
    expect(first.totals.tax).toBe('83.00');
    await finalise(first);
    await worked(addDays(monday, 3), 10);
    expect((await start({ weeks: 2 })).body.error.fields.firstDay).toContain('PAY-0001');
    const second = (await start()).body.payRun; // 1200 together: tax 203
    expect(second.totals).toMatchObject({ gross: '400.00', tax: '119.00' });
    expect((await start()).body.error.code).toBe('DRAFT_EXISTS');
    await finalise(second);
    expect((await as(owner).post(`/pay-runs/${first.id}/reopen`, { reason: 'Wrong rate' })).body.error.code).toBe('LATER_RUN');
    const { body } = await as(owner).post(`/pay-runs/${second.id}/reopen`, { reason: 'Wrong rate' });
    expect(body.payRun).toMatchObject({ status: 'draft', totals: { gross: '400.00' } });
  });

  it('pays back approved claims without tax, and undoes that when reopened', async () => {
    await worked(monday, 8);
    const { rows: [category] } = await query(`INSERT INTO expense_categories (tenant_id, name) VALUES ($1, $2) RETURNING id`, [tenantId, `Materials ${Date.now()}`]);
    const { rows: [claim] } = await query(
      `INSERT INTO expense_claims (tenant_id, user_id, project_id, category_id, spent_on, description, amount, gst_amount, payment_details, status, submitted_on)
       VALUES ($1, $2, $3, $4, $5, 'Screws', 55, 5, 'BSB 000-000', 'approved', $5) RETURNING id`, [tenantId, worker.userId, projectId, category.id, monday]);
    const { id, claimCount } = (await start()).body.payRun;
    expect(claimCount).toBe(1);
    const { body: { payRun } } = await as(owner).put(`/pay-runs/${id}/claims`, { includeClaims: true });
    expect(payRun.totals).toEqual({ gross: '320.00', tax: '0.00', reimbursed: '55.00', net: '375.00', superAmount: '38.40' });
    await finalise(payRun);
    const status = async () => (await as(owner).get(`/expense-claims/${claim.id}`)).body.claim;
    expect(await status()).toMatchObject({ status: 'paid', reference: 'PAY-0001' });
    expect((await as(owner).post(`/expense-claims/${claim.id}/undo-pay`, {})).body.error.code).toBe('PAID_IN_PAY_RUN');
    await as(owner).post(`/pay-runs/${id}/reopen`, { reason: 'Wrong week' });
    expect(await status()).toMatchObject({ status: 'approved', reference: null });
  });

  it('checks the dates', async () => {
    expect((await start({ firstDay: addDays(today, 8) })).body.error.fields.firstDay).toBeTruthy();
    expect((await start({ payOn: addDays(monday, -1) })).body.error.fields.payOn).toBeTruthy();
    expect((await start({ weeks: 3 })).status).toBe(400);
    // Any day of the week finds its Monday
    expect((await start({ firstDay: addDays(monday, 3) })).body.payRun).toMatchObject({ firstDay: monday, lastDay: addDays(monday, 6) });
  });

  it('warns when the payday is in a year without its own tax table', async () => {
    await worked(monday, 8);
    const { id } = (await start()).body.payRun;
    await query(`UPDATE pay_runs SET pay_on = '2027-07-02' WHERE id = $1`, [id]);
    expect(await open(id)).toMatchObject({ oldTable: true, taxTableFrom: '2026-07-01' });
  });

  it('is only for the office of the same business', async () => {
    const { id } = (await start()).body.payRun;
    for (const who of [worker, supervisor]) expect((await as(who).get('/pay-runs')).status).toBe(403);
    const other = await signedIn(app, request);
    expect((await as(other).get(`/pay-runs/${id}`)).status).toBe(404);
    expect((await as(other).delete(`/pay-runs/${id}`)).status).toBe(404);
    expect((await as(owner).delete(`/pay-runs/${id}`)).status).toBe(204);
  });
});
