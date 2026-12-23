// Payslips (F6, F7): private to their owner and the office, fixed once the run is finalised
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal, weekStart } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
const today = todayLocal();
const monday = addDays(weekStart(today), -14);
let tenantId; let owner; let worker; let supervisor; let projectId;

const setRecord = (superFund, who = worker) => as(owner).put(`/employees/${who.userId}`, { jobTitle: '', startedOn: '', employmentBasis: 'casual', jobReady: false, taxScale: 'threshold', superFund });
const worked = (who, day, hours) => query(
  `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, approved_at, approved_by)
   VALUES ($1, $2, $3, $4::date, $4::date + time '07:00', $4::date + time '07:00' + make_interval(hours => $5), now(), $6)`, [tenantId, projectId, who.userId, day, hours, owner.userId]);
async function payWeek(firstDay) {
  const { payRun } = (await as(owner).post('/pay-runs', { firstDay, weeks: 1, payOn: today })).body;
  return (await as(owner).post(`/pay-runs/${payRun.id}/finalise`, { gross: payRun.totals.gross, net: payRun.totals.net })).body.payRun;
}
const mine = async (who = worker) => (await as(who).get('/payslips')).body.items;

beforeAll(async () => {
  tenantId = await createTenant();
  await query(`UPDATE tenants SET abn = '51824753556' WHERE id = $1`, [tenantId]);
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
  for (const who of [worker, supervisor]) await query(`INSERT INTO pay_rates (tenant_id, user_id, hourly_rate, effective_from) VALUES ($1, $2, 40, '2025-01-01')`, [tenantId, who.userId]);
  await setRecord('AustralianSuper', supervisor);
});
beforeEach(async () => {
  for (const table of ['time_entries', 'payslips', 'pay_runs', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
  await setRecord('Cbus');
});
afterAll(async () => { await pool.end(); });

describe('Payslips', () => {
  it('shows what Fair Work asks for, and adds up the financial year', async () => {
    await worked(worker, monday, 10);
    await worked(worker, addDays(monday, 7), 20);
    expect(await mine()).toEqual([]);
    await payWeek(monday); // 400: tax 6
    await payWeek(addDays(monday, 7)); // 800: tax 83
    const [latest, first] = await mine();
    const { body: { payslip } } = await as(worker).get(`/payslips/${latest.id}`);
    expect(payslip).toMatchObject({ number: 'PAY-0002', workerName: 'Test employee', employerName: 'Test Builders Pty Ltd', employerAbn: '51824753556', payOn: today, gross: '800.00', tax: '83.00', net: '717.00', superAmount: '96.00', superFund: 'Cbus', year: { gross: '1200.00', tax: '89.00', superAmount: '144.00' } });
    expect(payslip.lines).toEqual([{ kind: 'hours', label: 'Hours', minutes: 1200, rate: '40.00', amount: '800.00' }]);
    expect((await as(worker).get(`/payslips/${first.id}`)).body.payslip.year.gross).toBe('400.00');
  });

  it('keeps the fund of the day, but fills in one that was missing', async () => {
    await setRecord('');
    await worked(worker, monday, 10);
    await payWeek(monday);
    expect((await mine())[0].superFund).toBeNull();
    await setRecord('Cbus');
    expect((await mine())[0].superFund).toBe('Cbus');
    await worked(worker, addDays(monday, 7), 10);
    await payWeek(addDays(monday, 7));
    await setRecord('Hostplus');
    expect((await mine())[0].superFund).toBe('Cbus');
  });

  it('is private to its owner and the office', async () => {
    await worked(worker, monday, 10);
    await worked(supervisor, monday, 10);
    await payWeek(monday);
    const [slip] = await mine();
    expect(await mine(supervisor)).toHaveLength(1);
    for (const path of ['', '/pdf']) {
      expect((await as(owner).get(`/payslips/${slip.id}${path}`)).status).toBe(200);
      expect((await as(supervisor).get(`/payslips/${slip.id}${path}`)).status).toBe(404);
      expect((await as(await signedIn(app, request)).get(`/payslips/${slip.id}${path}`)).status).toBe(404);
    }
    expect((await as(await signedIn(app, request, { tenantId, role: 'client' })).get(`/payslips/${slip.id}`)).status).toBe(403);
  });

  it('downloads as a PDF with a clear file name', async () => {
    await worked(worker, monday, 10);
    await payWeek(monday);
    const pdf = await as(worker).get(`/payslips/${(await mine())[0].id}/pdf`);
    expect(pdf.headers['content-disposition']).toContain(`Payslip-Test-employee-${today}.pdf`);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('tells the worker, and takes the payslip back when the run is reopened', async () => {
    await worked(worker, monday, 10);
    const run = await payWeek(monday);
    const told = async () => (await query(`SELECT title, link FROM notifications WHERE user_id = $1 AND kind = 'pay'`, [worker.userId])).rows;
    expect(await told()).toEqual([{ title: 'Your payslip is ready', link: `/payslips/${run.payslips[0].id}` }]);
    await as(owner).post(`/pay-runs/${run.id}/reopen`, { reason: 'Wrong rate' });
    expect(await told()).toEqual([{ title: 'Your office is correcting your payslip', link: '/payslips' }]);
    expect(await mine()).toEqual([]);
  });

  it('gives the accountant one safe row per person', async () => {
    await query(`UPDATE users SET full_name = '=Danger "Dan"' WHERE id = $1`, [worker.userId]);
    await worked(worker, monday, 10);
    const { id } = await payWeek(monday);
    const { text, headers } = await as(owner).get(`/pay-runs/${id}/csv`);
    expect(headers['content-type']).toContain('text/csv');
    expect(text.split('\r\n')[1]).toBe(`"PAY-0001","${monday}","${addDays(monday, 6)}","${today}","'=Danger ""Dan""","400.00","6.00","0.00","394.00","48.00","Cbus"`);
    expect((await as(worker).get(`/pay-runs/${id}/csv`)).status).toBe(403);
  });
});
