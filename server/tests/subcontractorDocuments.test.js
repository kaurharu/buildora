// The compliance gate (H1): no work without valid insurance and licences, and no documents without sharing
import { describe, it, expect, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { runComplianceJobs } from '../src/jobs/complianceJobs.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
  };
};
const day = (n) => addDays(todayLocal(), n);

let mainId;
let subId;
let main;
let sub;
beforeEach(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: 'Bright Painting' });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  await main.post('/subcontractors', { contractorId: subId });
});
afterAll(async () => {
  await pool.end();
});

const licence = async (type, expiresOn, who = sub) => (await who.post('/me/licences', { type, number: 'N-1', expiresOn, forBusiness: true })).body.licence.id;
const allGood = async (expiresOn = day(200)) => {
  await licence('Public liability insurance', expiresOn);
  await licence('Trade licence', day(300));
  await main.post(`/subcontractors/${subId}/documents/ask`);
  await sub.post(`/document-requests/${mainId}/share`);
};
const documents = async () => (await main.get(`/subcontractors/${subId}/documents`)).body.documents;
const states = async () => Object.fromEntries((await documents()).items.map((i) => [i.key, i.state]));
async function plannedJob() {
  const projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  const painter = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter');
  return (await main.post(`/projects/${projectId}/work-packages`, { tradeId: painter.id, subcontractorId: subId, scope: 'Walls', agreedPrice: '1000' })).body.workPackage.id;
}
const send = (id) => main.post(`/work-packages/${id}/send`);
const accept = async (id) => sub.post(`/jobs-for-others/${id}/accept`, { sentAt: (await sub.get(`/jobs-for-others/${id}`)).body.job.sentAt });
const titles = async (who) => (await who.get('/notifications')).body.items.map((n) => n.title);

describe('Documents of a subcontractor (H1)', () => {
  it('stay private until the subcontractor shares them', async () => {
    await licence('Public liability insurance', day(-5));
    expect(await documents()).toMatchObject({ shared: false, ok: false, items: [{ state: null }, { state: null }] });
    const refused = (await send(await plannedJob())).body.error;
    expect(refused).toMatchObject({ code: 'DOCUMENTS_NEEDED' });
    expect(refused.message).toMatch(/not shared/);
    expect(refused.message).not.toMatch(/expired/);
    expect((await sub.post(`/document-requests/${mainId}/share`)).status).toBe(404); // nobody asked yet

    expect((await main.post(`/subcontractors/${subId}/documents/ask`)).body.documents.askedAt).toBeTruthy();
    expect((await main.post(`/subcontractors/${subId}/documents/ask`)).body.error.code).toBe('ASKED_TODAY');
    expect(await titles(sub)).toContain('Harbour Build Co asks for your documents');
    expect((await sub.get('/document-requests')).body.items).toEqual([{ id: mainId, businessName: 'Harbour Build Co', shared: false, good: false }]);

    await sub.post(`/document-requests/${mainId}/share`);
    expect(await titles(main)).toContain('Bright Painting shared its documents with you');
    expect(await states()).toEqual({ public_liability: 'expired', licence: 'missing' });
    await sub.post(`/document-requests/${mainId}/unshare`);
    expect((await documents()).items[0]).toEqual({ key: 'public_liability', label: 'Public liability insurance', state: null });
  });

  it('are private to the two businesses and their offices', async () => {
    await allGood();
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/subcontractors/${subId}/documents`)).status).toBe(404);
    expect((await stranger.get(`/document-requests/${mainId}`)).status).toBe(404);
    const supervisor = as(await signedIn(app, request, { tenantId: mainId, role: 'supervisor' }));
    expect((await supervisor.get(`/subcontractors/${subId}/documents`)).status).toBe(403);
    expect((await supervisor.put('/subcontractors/requirements', { required: [] })).status).toBe(403);
  });

  it('count the newest one, and insurance only with an expiry date', async () => {
    await allGood(day(-5));
    expect((await states()).public_liability).toBe('expired');
    await licence('Public liability insurance', '');
    expect((await states()).public_liability).toBe('expired');
    await licence('Public liability insurance', day(20));
    expect(await documents()).toMatchObject({ ok: true, items: [{ state: 'expiring', daysLeft: 20 }, { state: 'valid' }] });
    expect((await main.get('/subcontractors')).body.items[0].documentsOk).toBe(true);
  });

  it('never counts the insurance of an ABN worker as the insurance of the business', async () => {
    const worker = as(await signedIn(app, request, { tenantId: subId, role: 'employee', employeeType: 'abn' }));
    await licence('Public liability insurance', day(200), worker);
    await main.post(`/subcontractors/${subId}/documents/ask`);
    await sub.post(`/document-requests/${mainId}/share`);
    expect((await states()).public_liability).toBe('missing');
  });

  it('are checked when a job is sent, accepted and started', async () => {
    await allGood();
    const id = await plannedJob();
    expect((await send(id)).status).toBe(200);
    const setExpiry = (date) => query(`UPDATE user_licences SET expires_on = $2 WHERE tenant_id = $1 AND type = 'Public liability insurance'`, [subId, date]);

    await setExpiry(day(-1));
    expect((await sub.get(`/jobs-for-others/${id}`)).body.job.documentsOk).toBe(false);
    const refused = (await accept(id)).body.error;
    expect(refused).toMatchObject({ code: 'DOCUMENTS_NEEDED', message: expect.stringMatching(/^Public liability insurance expired on /) });
    await setExpiry(day(0)); // the last day still counts
    expect((await accept(id)).status).toBe(200);
    await setExpiry(day(-1));
    expect((await sub.post(`/jobs-for-others/${id}/start`)).body.error.code).toBe('DOCUMENTS_NEEDED');
    await setExpiry(day(100));
    expect((await sub.post(`/jobs-for-others/${id}/start`)).body.job.status).toBe('working');
    expect((await send(await plannedJob())).status).toBe(200);
  });

  it('are the ones the main contractor chose', async () => {
    expect((await main.get('/subcontractors/requirements')).body.items.map((i) => i.required)).toEqual([true, true, false, false]);
    expect((await main.put('/subcontractors/requirements', { required: ['passport'] })).status).toBe(400);
    await main.put('/subcontractors/requirements', { required: ['workers_comp'] });
    expect((await documents()).items.map((i) => i.key)).toEqual(['workers_comp']);
    await main.put('/subcontractors/requirements', { required: [] });
    expect((await send(await plannedJob())).status).toBe(200);
    expect((await main.post(`/subcontractors/${subId}/documents/ask`)).body.error.code).toBe('NOTHING_REQUIRED');
  });

  it('warn both offices once before the end, and once after it', async () => {
    await allGood(day(10));
    const run = (n, time = '09:00') => runComplianceJobs({ now: new Date(`${day(n)}T${time}:00+10:00`), tenantId: mainId }).then((r) => r.complianceAlerts);
    expect(await run(0)).toBe(0); // no open job yet
    await send(await plannedJob());
    expect(await run(0, '06:00')).toBe(0); // too early in the day
    expect(await run(0)).toBe(1);
    expect(await run(1)).toBe(0);
    expect(await run(11)).toBe(1);
    expect(await run(12)).toBe(0);
    expect(await titles(main)).toContain('Bright Painting: Public liability insurance has expired');
    expect(await titles(sub)).toContain('Your Public liability insurance has expired');
  });
});
