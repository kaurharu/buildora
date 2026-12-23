// Invoices from ABN workers (F3, F4): approved hours × the rate of the day, billed once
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
const monday = addDays(weekStart(todayLocal()), -7);
let tenantId; let owner; let worker; let projectId;
const worked = (day, hours, { approved = true, breakMinutes = 0 } = {}) => query(
  `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, clocked_out_at, break_minutes, approved_at, approved_by)
   VALUES ($1, $2, $3, $4::date, $4::date + time '07:00', $4::date + time '07:00' + make_interval(hours => $5), $6, $7, $8)`,
  [tenantId, projectId, worker.userId, day, hours, breakMinutes, approved ? new Date() : null, approved ? owner.userId : null]);
const setRate = (hourlyRate, from) => query('INSERT INTO pay_rates (tenant_id, user_id, hourly_rate, effective_from) VALUES ($1, $2, $3, $4)', [tenantId, worker.userId, hourlyRate, from]);
const setBusiness = (gst, abn = '51824753556') => query('UPDATE memberships SET gst_registered = $3, abn = $4 WHERE tenant_id = $1 AND user_id = $2', [tenantId, worker.userId, gst, abn]);
const ready = async () => (await as(worker).get('/worker-invoices/ready')).body;
const send = async (body = {}) => as(worker).post('/worker-invoices', { total: (await ready()).total, dueOn: addDays(todayLocal(), 14), paymentDetails: 'Sam Lee, BSB 000-000, 123456', ...body });

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
});
beforeEach(async () => {
  for (const table of ['time_entries', 'worker_invoices', 'pay_rates', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
  await setBusiness(true);
  await setRate('60', '2026-01-01');
});
afterAll(async () => { await pool.end(); });

describe('Invoices from ABN workers', () => {
  it('prices each day at its own rate, takes breaks off and adds GST', async () => {
    await setRate('65', addDays(monday, 1));
    await worked(monday, 8, { breakMinutes: 30 }); // 7.5 h × 60
    await worked(addDays(monday, 1), 8); // 8 h × 65
    await worked(addDays(monday, 2), 8, { approved: false });
    expect(await ready()).toMatchObject({ subtotal: '970.00', gstRate: 10, gst: '97.00', total: '1067.00', waitingMinutes: 480, withoutRate: 0 });
    await setBusiness(false);
    expect(await ready()).toMatchObject({ gst: '0.00', total: '970.00' });
  });

  it('sends the invoice once, tells the office, and fixes what it says', async () => {
    await worked(monday, 8);
    const { status, body } = await send();
    expect(status).toBe(201);
    expect(body.invoice).toMatchObject({ number: 'INV-0001', title: 'Tax invoice', status: 'submitted', total: '528.00' });
    expect((await ready()).hours).toEqual([]);
    expect((await send({ total: '528.00' })).body.error.code).toBe('NOTHING_TO_INVOICE');
    await query('UPDATE pay_rates SET hourly_rate = 99 WHERE tenant_id = $1', [tenantId]);
    const url = `/worker-invoices/${body.invoice.id}`;
    expect((await as(owner).get(url)).body.invoice.lines).toEqual([{ day: monday, projectName: '12 Wattle St', minutes: 480, rate: '60.00', amount: '480.00' }]);
    expect((await as(owner).get('/worker-invoices')).body.items).toHaveLength(1);
    const { rows } = await query(`SELECT title, link FROM notifications WHERE user_id = $1 AND kind = 'invoice'`, [owner.userId]);
    expect(rows).toEqual([{ title: 'Invoice from Test employee', link: url }]);
    const pdf = await as(owner).get(`${url}/pdf`);
    expect(pdf.headers['content-disposition']).toContain('Test-employee-INV-0001.pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('sends only one of two invoices pressed at the same moment', async () => {
    await worked(monday, 8);
    const results = await Promise.all([send({ total: '528.00' }), send({ total: '528.00' })]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
  });

  it('sends nothing when the total is no longer what the worker saw', async () => {
    await worked(monday, 8);
    const { total } = await ready();
    await worked(addDays(monday, 1), 8);
    expect((await send({ total })).body.error.code).toBe('HOURS_CHANGED');
  });

  it('keeps invoiced hours approved until the worker withdraws the invoice', async () => {
    await worked(monday, 8);
    const { id } = (await send()).body.invoice;
    const undo = () => as(owner).post(`/timesheets/${worker.userId}/undo-approval`, { week: monday });
    expect((await undo()).body.error.code).toBe('ALREADY_INVOICED');
    expect((await as(owner).post(`/worker-invoices/${id}/withdraw`)).status).toBe(403);
    expect((await as(worker).post(`/worker-invoices/${id}/withdraw`)).body.invoice.status).toBe('withdrawn');
    expect((await as(worker).post(`/worker-invoices/${id}/withdraw`)).body.error.code).toBe('INVOICE_CHANGED');
    expect((await send()).body.invoice.number).toBe('INV-0002');
    await query('UPDATE time_entries SET worker_invoice_id = NULL WHERE tenant_id = $1', [tenantId]);
    expect((await undo()).status).toBe(200);
  });

  it('needs an ABN and a pay rate', async () => {
    await worked(monday, 8);
    await setBusiness(true, null);
    expect((await ready()).hasAbn).toBe(false);
    expect((await send()).body.error.code).toBe('ABN_MISSING');
    await setBusiness(true);
    await query('DELETE FROM pay_rates WHERE tenant_id = $1', [tenantId]);
    expect(await ready()).toMatchObject({ hours: [], withoutRate: 1 });
  });

  it('shows a message on each wrong field', async () => {
    await worked(monday, 8);
    expect((await send({ paymentDetails: '' })).body.error.fields).toHaveProperty('paymentDetails');
    expect((await send({ dueOn: addDays(todayLocal(), -1) })).body.error.fields).toHaveProperty('dueOn');
  });

  it('keeps invoices to the worker and the office of the same business', async () => {
    await worked(monday, 8);
    const url = `/worker-invoices/${(await send()).body.invoice.id}`;
    const colleague = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
    const stranger = await signedIn(app, request);
    for (const who of [colleague, stranger]) for (const path of [url, `${url}/pdf`]) expect((await as(who).get(path)).status).toBe(404);
    expect((await as(colleague).post(`${url}/withdraw`)).status).toBe(404);
    expect((await as(stranger).get('/worker-invoices')).body.items).toEqual([]);
    const onPayroll = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
    expect((await as(onPayroll).get('/worker-invoices/ready')).status).toBe(403);
    const supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
    expect((await as(supervisor).get('/worker-invoices')).status).toBe(403);
  });

  describe('Paying', () => {
    let url;
    const act = (action, body = {}, who = owner) => as(who).post(`${url}/${action}`, body);
    const pay = (body = {}) => act('pay', { paidOn: todayLocal(), reference: 'NAB 4471', ...body });
    beforeEach(async () => {
      await worked(monday, 8);
      url = `/worker-invoices/${(await send()).body.invoice.id}`;
    });

    it('goes from approved to delayed to paid, and tells the worker each time', async () => {
      expect((await pay()).body.error.code).toBe('STATUS_CHANGED'); // never before it is approved
      expect((await act('approve')).body.invoice.status).toBe('approved');
      const expectedOn = addDays(todayLocal(), 20);
      expect((await act('delay', { expectedOn, reason: 'Our client pays us next week' })).body.invoice).toMatchObject({ status: 'delayed', expectedOn, overdue: false });
      const { invoice } = (await pay()).body;
      expect(invoice).toMatchObject({ status: 'paid', paidOn: todayLocal(), reference: 'NAB 4471', expectedOn: null, reason: null });
      expect(invoice.events.map((e) => e.status)).toEqual(['submitted', 'approved', 'delayed', 'paid']);
      expect((await pay()).body.error.code).toBe('STATUS_CHANGED');
      const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1 AND kind = 'pay' ORDER BY created_at`, [worker.userId]);
      expect(rows.map((r) => r.title)).toEqual(['INV-0001 was approved', 'INV-0001 will be paid later', 'INV-0001 was paid']);
      expect((await act('undo-pay')).body.invoice).toMatchObject({ status: 'approved', paidOn: null, reference: null });
      expect((await as(owner).get(`${url}/pdf`)).status).toBe(200);
    });

    it('gives the hours of a rejected invoice back, so the worker can send a new one', async () => {
      expect((await act('reject', { reason: '' })).body.error.fields).toHaveProperty('reason');
      expect((await act('reject', { reason: 'GST is not right' })).body.invoice).toMatchObject({ status: 'rejected', reason: 'GST is not right' });
      expect((await send()).body.invoice.number).toBe('INV-0002');
      expect((await act('approve')).body.error.code).toBe('STATUS_CHANGED');
    });

    it('stops the worker from withdrawing an approved invoice', async () => {
      await act('approve');
      expect((await act('withdraw', {}, worker)).body.error.code).toBe('INVOICE_CHANGED');
    });

    it('pays only once when two people press at the same moment', async () => {
      await act('approve');
      const results = await Promise.all([pay(), pay({ reference: 'CBA 1' })]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 422]);
    });

    it('shows a message on each wrong field, and lists by status', async () => {
      await act('approve');
      expect((await pay({ paidOn: addDays(todayLocal(), 1) })).body.error.fields).toHaveProperty('paidOn');
      expect((await pay({ reference: '' })).body.error.fields).toHaveProperty('reference');
      expect((await act('delay', { expectedOn: addDays(todayLocal(), -1), reason: 'Later' })).body.error.fields).toHaveProperty('expectedOn');
      expect((await as(owner).get('/worker-invoices?status=approved')).body.items).toHaveLength(1);
      expect((await as(owner).get('/worker-invoices?status=paid')).body.items).toHaveLength(0);
    });

    it('is only for the office of the same business', async () => {
      const stranger = await signedIn(app, request);
      expect((await act('approve', {}, worker)).status).toBe(403);
      expect((await act('approve', {}, stranger)).status).toBe(404);
    });
  });
});
