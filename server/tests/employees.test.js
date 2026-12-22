// Employee records and pay rates (3.1, 3.2, 3.3, F8): private to the employer, one rate per first day
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
const today = todayLocal();
const details = { jobTitle: 'Carpenter', startedOn: '2025-03-10', employmentBasis: 'casual', jobReady: true };
let tenantId; let owner; let officeAdmin; let supervisor; let worker; let contractor; let client;

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  officeAdmin = await signedIn(app, request, { tenantId, role: 'office_admin' });
  supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  contractor = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  client = await signedIn(app, request, { tenantId, role: 'client' });
});
afterAll(async () => { await pool.end(); });

describe('Employee records and pay rates', () => {
  it('lists workers and supervisors, with nothing filled in at first', async () => {
    const { body } = await as(owner).get('/employees');
    expect(body.items.map((e) => e.id).sort()).toEqual([supervisor.userId, worker.userId, contractor.userId].sort());
    expect(body.items.find((e) => e.id === supervisor.userId)).toMatchObject({ employeeType: 'tfn', hourlyRate: null, jobReady: false });
  });

  it('saves job details, and ignores casual or full time for an ABN worker', async () => {
    const saved = await as(owner).put(`/employees/${worker.userId}`, details);
    expect(saved.status).toBe(200);
    expect(saved.body.employee).toMatchObject(details);
    const abn = await as(owner).put(`/employees/${contractor.userId}`, { ...details, startedOn: '', jobReady: false });
    expect(abn.body.employee).toMatchObject({ jobTitle: 'Carpenter', startedOn: null, employmentBasis: null, jobReady: false });
  });

  it('picks today’s rate, and keeps the earlier and the planned ones', async () => {
    const url = `/employees/${worker.userId}/rates`;
    await as(owner).post(url, { hourlyRate: '40', effectiveFrom: addDays(today, -60) });
    await as(owner).post(url, { hourlyRate: '42.50', effectiveFrom: today });
    const { status, body } = await as(owner).post(url, { hourlyRate: '45', effectiveFrom: addDays(today, 30) });
    expect(status).toBe(201);
    expect(body.rates.current).toMatchObject({ hourlyRate: '42.50', effectiveFrom: today });
    expect(body.rates.earlier.map((r) => r.hourlyRate)).toEqual(['40.00']);
    expect(body.rates.upcoming.map((r) => r.hourlyRate)).toEqual(['45.00']);
    const list = await as(owner).get('/employees');
    expect(list.body.items.find((e) => e.id === worker.userId).hourlyRate).toBe('42.50');
  });

  it('corrects a rate on the same first day, and the activity log keeps both values', async () => {
    const { body } = await as(owner).post(`/employees/${worker.userId}/rates`, { hourlyRate: '43', effectiveFrom: today });
    expect(body.rates.current.hourlyRate).toBe('43.00');
    expect(body.rates.earlier).toHaveLength(1);
    const log = await as(owner).get('/audit?type=employee');
    expect(log.body.items[0]).toMatchObject({ action: 'update', before: { hourly_rate: '42.50' }, after: { hourly_rate: '43.00' } });
  });

  it('removes a planned rate, but never one that has started', async () => {
    const { rates } = (await as(owner).get(`/employees/${worker.userId}`)).body;
    const remove = (r, userId = worker.userId) => as(owner).delete(`/employees/${userId}/rates/${r.id}`);
    expect((await remove(rates.current)).body.error.code).toBe('ALREADY_IN_USE');
    expect((await remove(rates.upcoming[0], contractor.userId)).status).toBe(404);
    expect((await remove(rates.upcoming[0])).body.rates.upcoming).toEqual([]);
  });

  it('shows a message on each wrong field', async () => {
    const fields = async (body) => (await as(owner).post(`/employees/${worker.userId}/rates`, body)).body.error.fields;
    expect(Object.keys(await fields({ hourlyRate: '0', effectiveFrom: '' })).sort()).toEqual(['effectiveFrom', 'hourlyRate']);
    expect(await fields({ hourlyRate: '42.505', effectiveFrom: today })).toHaveProperty('hourlyRate');
    expect(await fields({ hourlyRate: '42', effectiveFrom: '2062-01-01' })).toHaveProperty('effectiveFrom');
    const record = await as(owner).put(`/employees/${worker.userId}`, { ...details, employmentBasis: 'sometimes' });
    expect(record.body.error.fields).toHaveProperty('employmentBasis');
  });

  it('lets the Office Admin only look, and keeps everyone else out', async () => {
    const url = `/employees/${worker.userId}`;
    expect((await as(officeAdmin).get(url)).status).toBe(200);
    expect((await as(officeAdmin).put(url, details)).status).toBe(403);
    expect((await as(officeAdmin).post(`${url}/rates`, { hourlyRate: '99', effectiveFrom: today })).status).toBe(403);
    for (const person of [supervisor, worker, contractor, client]) expect((await as(person).get(url)).status).toBe(403);
  });

  it('never shows or changes another business’s employees', async () => {
    const other = await signedIn(app, request);
    const url = `/employees/${worker.userId}`;
    expect((await as(other).get('/employees')).body.items).toEqual([]);
    expect((await as(other).get(url)).status).toBe(404);
    expect((await as(other).put(url, details)).status).toBe(404);
    expect((await as(other).post(`${url}/rates`, { hourlyRate: '99', effectiveFrom: today })).status).toBe(404);
    expect((await as(owner).get(`/employees/${client.userId}`)).status).toBe(404);
  });
});
