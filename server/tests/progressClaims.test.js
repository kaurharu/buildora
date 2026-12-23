// Progress claims with retention (H4)
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { cents, progressAmounts } from '../src/modules/progressClaims/amounts.js';
import { createTenant, giveDocuments, signedIn } from './helpers.js';

const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
  };
};

let main;
let sub;
let subId;
let mainId;
let painter;
let projectId;
let jobId;
beforeAll(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: 'Bright Painting' });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  await query(`UPDATE tenants SET abn = '51824753556', gst_registered = true WHERE id = $1`, [subId]);
  await main.post('/subcontractors', { contractorId: subId });
  await giveDocuments(mainId, subId);
  painter = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter').id;
  projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
});
beforeEach(async () => {
  const body = { tradeId: painter, subcontractorId: subId, scope: 'Walls', agreedPrice: '16900', retentionPct: '5' };
  jobId = (await main.post(`/projects/${projectId}/work-packages`, body)).body.workPackage.id;
  await main.post(`/work-packages/${jobId}/send`);
  await sub.post(`/jobs-for-others/${jobId}/accept`, { sentAt: (await sub.get(`/jobs-for-others/${jobId}`)).body.job.sentAt });
  await sub.post(`/jobs-for-others/${jobId}/start`);
});
afterAll(async () => {
  await pool.end();
});

const claim = (percentDone, total, extra = {}) =>
  sub.post('/progress-claims', { jobId, kind: 'progress', percentDone, total, dueOn: addDays(todayLocal(), 14), paymentDetails: 'BSB 000-000 Acc 123', ...extra });
const money = async (who = sub) => (await who.get(`/progress-claims/job/${jobId}`)).body;
const setStatus = (id, status) => query(`UPDATE progress_claims SET status = $2, paid_on = CASE WHEN $2 = 'paid' THEN submitted_on END, payment_reference = CASE WHEN $2 = 'paid' THEN 'R-1' END WHERE id = $1`, [id, status]);

describe('Progress claims (H4)', () => {
  it('keeps the retention back, claim by claim, and pays it out at the end', async () => {
    const first = await claim(50, '8830.25');
    expect(first.status).toBe(201);
    expect(first.body.claim).toMatchObject({ number: 'PC-1', status: 'submitted', workAmount: '8450.00', retentionAmount: '422.50', subtotal: '8027.50', gst: '802.75', total: '8830.25', mine: true });
    expect((await main.get('/notifications')).body.items[0]).toMatchObject({ kind: 'progress_claim', title: 'Bright Painting sent claim PC-1' });
    expect((await money(main))).toMatchObject({ next: null, summary: { claimed: '8450.00', held: '422.50', approved: '0.00', left: '8450.00' }, items: [{ mine: false }] });
    expect((await claim(100, '8830.25')).body.error.code).toBe('CLAIM_NOT_POSSIBLE'); // the first is still waiting

    await setStatus(first.body.claim.id, 'paid');
    await setStatus((await claim(100, '8830.25')).body.claim.id, 'approved');
    expect((await money())).toMatchObject({ summary: { claimed: '16900.00', held: '845.00', approved: '16055.00', paid: '8027.50', left: '0.00' }, next: { kind: null, why: expect.stringMatching(/complete/) } });

    await sub.post(`/jobs-for-others/${jobId}/complete`);
    expect((await money()).next.kind).toBe('retention');
    const last = await claim(undefined, '929.50', { kind: 'retention' });
    expect(last.body.claim).toMatchObject({ number: 'PC-3', kind: 'retention', workAmount: '0.00', retentionAmount: '-845.00', subtotal: '845.00', total: '929.50' });
    expect((await money()).summary.held).toBe('0.00');
  });

  it('adds up to exactly the price, however it is split', () => {
    for (const [price, pct] of [['100.01', 5], ['3333.33', 7.5], ['16900.00', 10]]) {
      let claimed = 0;
      let held = 0;
      for (const percent of [33.3, 33.4, 66.7, 99.9, 100]) {
        const a = progressAmounts({ price: cents(price), retentionPct: pct, claimed, held, percent, gstRate: 10 });
        claimed += a.work;
        held += a.retention;
      }
      expect(claimed).toBe(cents(price));
      expect(held).toBe(Math.round((cents(price) * pct) / 100));
    }
  });

  it('charges no GST for a business that is not registered', async () => {
    await query('UPDATE tenants SET gst_registered = false WHERE id = $1', [subId]);
    expect((await claim(50, '8027.50')).body.claim).toMatchObject({ gstRate: 0, gst: '0.00', title: 'Invoice' });
    await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [subId]);
  });

  it('checks the percentage, the total, the date and the ABN', async () => {
    expect(Object.keys((await claim(101, '1.00', { dueOn: 'x', paymentDetails: '' })).body.error.fields).sort()).toEqual(['dueOn', 'paymentDetails', 'percentDone']);
    expect((await claim('', '1.00')).body.error.fields.percentDone).toMatch(/percentage/);
    expect((await claim(50, '1.00')).body.error.code).toBe('CLAIM_CHANGED');
    expect((await claim(50, '8830.25', { dueOn: addDays(todayLocal(), -1) })).body.error.fields.dueOn).toMatch(/today/);
    await setStatus((await claim(50, '8830.25')).body.claim.id, 'approved');
    expect((await claim(50, '0.00')).body.error.fields.percentDone).toMatch(/higher/);
    await query('UPDATE tenants SET abn = NULL WHERE id = $1', [subId]);
    expect((await claim(60, '1766.05')).body.error.code).toBe('ABN_MISSING');
    await query(`UPDATE tenants SET abn = '51824753556' WHERE id = $1`, [subId]);
  });

  it('can be withdrawn while it waits, and the work claimed again', async () => {
    const { id } = (await claim(50, '8830.25')).body.claim;
    expect((await main.post(`/work-packages/${jobId}/cancel`, { reason: 'Changed plans' })).body.error.code).toBe('CLAIM_OPEN');
    const res = await sub.post(`/progress-claims/${id}/withdraw`);
    expect(res.body.claim).toMatchObject({ status: 'withdrawn', events: [{ status: 'submitted' }, { status: 'withdrawn' }] });
    expect((await sub.post(`/progress-claims/${id}/withdraw`)).body.error.code).toBe('CLAIM_ANSWERED');
    expect((await money()).summary).toMatchObject({ claimed: '0.00', held: '0.00' });
    expect((await claim(50, '8830.25')).body.claim.number).toBe('PC-2');
  });

  it('is never sent twice by a double tap', async () => {
    const answers = await Promise.all([claim(50, '8830.25'), claim(50, '8830.25')]);
    expect(answers.map((r) => r.status).sort()).toEqual([201, 422]);
  });

  it('is approved, delayed and paid by the main contractor, and the subcontractor is told', async () => {
    const { id } = (await claim(50, '8830.25')).body.claim;
    const act = (action, body = {}, who = main) => who.post(`/progress-claims/${id}/${action}`, body);
    expect((await act('pay', { paidOn: todayLocal(), reference: 'R-1' })).body.error.code).toBe('STATUS_CHANGED'); // not before approving
    expect((await act('approve', {}, sub)).status).toBe(404); // never by the one who asks
    expect((await act('approve')).body.claim.status).toBe('approved');
    expect((await sub.post(`/progress-claims/${id}/withdraw`)).body.error.code).toBe('CLAIM_ANSWERED');
    expect((await act('delay', { expectedOn: addDays(todayLocal(), 20), reason: 'Waiting for the bank' })).body.claim).toMatchObject({ status: 'delayed', reason: 'Waiting for the bank' });
    const paid = await act('pay', { paidOn: todayLocal(), reference: 'R-1' });
    expect(paid.body.claim).toMatchObject({ status: 'paid', reference: 'R-1' });
    expect(paid.body.claim.events.map((e) => e.status)).toEqual(['submitted', 'approved', 'delayed', 'paid']);
    const news = (await sub.get('/notifications')).body.items.filter((n) => n.link === `/progress-claims/${id}`).map((n) => n.title);
    expect(news.sort()).toEqual(['Your claim PC-1 was approved', 'Your claim PC-1 was paid', 'Your claim PC-1 will be paid later']);
    expect((await main.get('/progress-claims?status=paid')).body.items.map((c) => c.id)).toContain(id);
    expect((await sub.get('/progress-claims')).body.items).toEqual([]); // nobody has to be paid by them
    const file = await main.get(`/progress-claims/${id}/pdf`);
    expect([file.status, file.type, file.body.subarray(0, 4).toString()]).toEqual([200, 'application/pdf', '%PDF']);
  });

  it('gives rejected work back, but only from the newest claim', async () => {
    const first = (await claim(50, '8830.25')).body.claim.id;
    await main.post(`/progress-claims/${first}/approve`, {});
    const second = (await claim(80, '5298.15')).body.claim.id;
    const reject = (id) => main.post(`/progress-claims/${id}/reject`, { reason: 'Not finished yet' });
    expect((await reject(first)).body.error.code).toBe('LATER_CLAIM');
    expect((await reject(second)).body.claim.status).toBe('rejected');
    expect((await money()).summary).toMatchObject({ claimed: '8450.00', left: '8450.00' });
    expect((await reject(first)).body.claim.status).toBe('rejected');
  });

  it('moves the approved part from committed to actual in the budget', async () => {
    const id = (await main.post('/projects', { name: 'Budget test', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
    await query('UPDATE work_packages SET project_id = $2 WHERE id = $1', [jobId, id]);
    const costs = async () => {
      const { costs: c } = (await main.get(`/projects/${id}/budget`)).body;
      const report = (await main.get('/reports/projects')).body.items.find((p) => p.id === id);
      expect([Number(report.committed), Number(report.actual)]).toEqual([Number(c.committedAmount), Number(c.actualAmount)]);
      return [Number(c.committedAmount), Number(c.actualAmount), c.lines.reduce((n, l) => n + l.packageCount, 0)];
    };
    expect(await costs()).toEqual([16900, 0, 1]);
    const { id: claimId } = (await claim(50, '8830.25')).body.claim;
    expect(await costs()).toEqual([16900, 0, 1]);
    await main.post(`/progress-claims/${claimId}/approve`, {});
    expect(await costs()).toEqual([16900, 8027.5, 1]);
    await main.post(`/work-packages/${jobId}/cancel`, { reason: 'Changed plans' });
    expect(await costs()).toEqual([8027.5, 8027.5, 1]);
  });

  it('is private to the offices of the two businesses, and only the subcontractor makes it', async () => {
    const { id } = (await claim(50, '8830.25')).body.claim;
    expect((await main.get(`/progress-claims/${id}`)).body.claim).toMatchObject({ mine: false, paymentDetails: 'BSB 000-000 Acc 123' });
    expect((await main.post(`/progress-claims/${id}/withdraw`)).status).toBe(404);
    const body = { jobId, kind: 'progress', percentDone: 60, total: '1.00', dueOn: addDays(todayLocal(), 14), paymentDetails: 'BSB 000-000' };
    expect((await main.post('/progress-claims', body)).status).toBe(404);
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/progress-claims/${id}`)).status).toBe(404);
    expect((await stranger.get(`/progress-claims/job/${jobId}`)).status).toBe(404);
    const supervisor = as(await signedIn(app, request, { tenantId: mainId, role: 'supervisor' }));
    expect((await supervisor.get(`/progress-claims/${id}`)).status).toBe(403);
  });
});
