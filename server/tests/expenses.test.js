// Expense claims (3.23, F11): a draft with receipts, sent to the office
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
let tenantId; let owner; let worker; let projectId; let categoryId;
const body = (more = {}) => ({ projectId, categoryId, spentOn: todayLocal(), description: 'Screws', amount: '55', gstAmount: '5', paymentDetails: 'Jo, BSB 000-000, 123456', ...more });
const create = async (more) => (await as(worker).post('/expense-claims', body(more))).body.claim;
async function addReceipt(id, { type = 'image/jpeg', who = worker } = {}) {
  const start = await as(who).post(`/expense-claims/${id}/receipts`, { fileName: 'receipt.jpg', mimeType: 'image/jpeg', sizeBytes: 100 });
  if (start.status !== 201) return start;
  await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(100), type);
  return as(who).post(`/expense-claims/${id}/receipts/${start.body.fileId}/confirm`);
}

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  projectId = (await as(owner).post('/projects', { name: '12 Wattle St', startDate: '2026-11-01', targetEndDate: '2027-08-30' })).body.project.id;
  await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, 'worker')`, [tenantId, projectId, worker.userId]);
  categoryId = (await as(owner).post('/expense-categories', { name: 'Fixings', costCodeId: '' })).body.items[0].id;
});
beforeEach(async () => {
  for (const table of ['expense_claims', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
});
afterAll(async () => { await pool.end(); });

describe('Expense claims', () => {
  it('needs a receipt before it can be sent, and only then the office sees it', async () => {
    const claim = await create();
    expect(claim).toMatchObject({ status: 'draft', amount: '55.00', gstAmount: '5.00', category: 'Fixings', receipts: [] });
    const url = `/expense-claims/${claim.id}`;
    expect((await as(owner).get(url)).status).toBe(404);
    expect((await as(worker).post(`${url}/submit`)).body.error.code).toBe('RECEIPT_MISSING');
    expect((await addReceipt(claim.id)).body.claim.receipts).toHaveLength(1);
    expect((await as(worker).post(`${url}/submit`)).body.claim).toMatchObject({ status: 'submitted', submittedOn: todayLocal() });
    expect((await as(owner).get(url)).body.claim.receipts[0].url).toContain('/expense_claim/');
    expect((await as(owner).get('/expense-claims')).body.items).toHaveLength(1);
    const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1 AND kind = 'expense'`, [owner.userId]);
    expect(rows).toEqual([{ title: 'Expense claim from Test employee' }]);
  });

  it('cannot change after it was sent, until the worker takes it back', async () => {
    const { id } = await create();
    const url = `/expense-claims/${id}`;
    const { claim } = (await addReceipt(id)).body;
    await as(worker).post(`${url}/submit`);
    const receipt = `${url}/receipts/${claim.receipts[0].id}`;
    for (const res of [await as(worker).put(url, body({ amount: '99' })), await addReceipt(id), await as(worker).delete(receipt), await as(worker).delete(url)]) expect(res.body.error.code).toBe('CLAIM_SENT');
    expect((await as(worker).post(`${url}/take-back`)).body.claim.status).toBe('draft');
    expect((await as(worker).put(url, body({ amount: '99', gstAmount: '9' }))).body.claim.amount).toBe('99.00');
    expect((await as(worker).delete(receipt)).body.claim.receipts).toEqual([]);
    expect((await as(worker).delete(url)).status).toBe(204);
    expect((await as(worker).get(url)).status).toBe(404);
  });

  it('refuses a file that is not a receipt, and a sixth one', async () => {
    const { id } = await create();
    expect((await addReceipt(id, { type: 'text/html' })).body.error.code).toBe('WRONG_FILE');
    for (let i = 0; i < 5; i += 1) await addReceipt(id);
    expect((await addReceipt(id)).body.error.code).toBe('TOO_MANY_RECEIPTS');
  });

  it('shows a message on each wrong field', async () => {
    const wrong = async (more) => Object.keys((await as(worker).post('/expense-claims', body(more))).body.error.fields);
    expect(await wrong({ gstAmount: '5.02' })).toEqual(['gstAmount']); // more than 1/11 of 55
    expect(await wrong({ amount: '0' })).toContain('amount');
    expect(await wrong({ spentOn: addDays(todayLocal(), 1) })).toEqual(['spentOn']);
    const { body: other } = await as(owner).post('/projects', { name: 'Not mine', startDate: '2026-11-01', targetEndDate: '2027-08-30' });
    expect(await wrong({ projectId: other.project.id })).toEqual(['projectId']);
    expect((await create({ gstAmount: '0' })).gstAmount).toBe('0.00');
  });

  it('keeps claims and receipts private', async () => {
    const { id } = await create();
    await addReceipt(id);
    const colleague = await signedIn(app, request, { tenantId, role: 'supervisor' });
    const stranger = await signedIn(app, request);
    await as(worker).post(`/expense-claims/${id}/submit`);
    for (const who of [colleague, stranger]) expect((await as(who).get(`/expense-claims/${id}`)).status).toBe(404);
    expect((await as(colleague).post(`/expense-claims/${id}/take-back`)).status).toBe(404);
    expect((await as(owner).post('/expense-claims', body())).status).toBe(403);
    expect((await as(owner).delete(`/projects/${projectId}`)).body.error.code).toBe('PROJECT_HAS_CLAIMS');
  });

  it('lets each business keep its own categories', async () => {
    const other = await signedIn(app, request);
    expect((await as(other).get('/expense-categories')).body.items).toEqual([]);
    expect((await as(other).post('/expense-categories/starter')).body.items).toHaveLength(6);
    expect((await as(other).post('/expense-categories/starter')).body.items).toHaveLength(6);
    expect((await as(other).post('/expense-categories', { name: 'tools', costCodeId: '' })).body.error.fields).toHaveProperty('name');
    expect((await as(other).put(`/expense-categories/${categoryId}`, { name: 'Mine', costCodeId: '' })).status).toBe(404);
    expect((await as(worker).get('/expense-categories')).status).toBe(403);
    await as(owner).post(`/expense-categories/${categoryId}/archive`);
    expect((await as(worker).get('/expense-claims/options')).body.categories).toEqual([]);
    await as(owner).post(`/expense-categories/${categoryId}/restore`);
  });

  describe('Approve and pay (F12)', () => {
    let url; let codeId;
    const act = (action, input = {}, who = owner) => as(who).post(`${url}/${action}`, input);
    const costs = async () => (await as(owner).get(`/projects/${projectId}/budget`)).body.costs;
    beforeAll(async () => {
      await as(owner).post('/cost-codes', { code: '03', name: 'Frame' });
      codeId = (await as(owner).post('/cost-codes', { code: '04', name: 'Roofing' })).body.items[0].id;
      await as(owner).put(`/expense-categories/${categoryId}`, { name: 'Fixings', costCodeId: codeId });
    });
    beforeEach(async () => {
      const { id } = await create();
      await addReceipt(id);
      url = `/expense-claims/${id}`;
      await as(worker).post(`${url}/submit`);
    });

    it('puts an approved claim in the budget without its GST, and the report agrees', async () => {
      expect((await costs()).actualAmount).toBe('0.00');
      expect((await act('approve')).body.claim).toMatchObject({ status: 'approved', costCodeId: codeId });
      const after = await costs();
      expect(after).toMatchObject({ committedAmount: '50.00', actualAmount: '50.00', claimedAmount: '50.00' });
      expect(after.lines).toMatchObject([{ costCodeId: codeId, code: '03', actual: '50.00', orderCount: 0, claimCount: 1 }]);
      const { items } = (await as(owner).get('/reports/projects')).body;
      expect(items.find((p) => p.id === projectId)).toMatchObject({ committed: '50.00', actual: '50.00' });
      await act('reject', { reason: 'Paid twice' });
      expect((await costs()).actualAmount).toBe('0.00');
    });

    it('is delayed, then paid, and the worker hears about it', async () => {
      expect((await act('pay', { paidOn: todayLocal(), reference: 'X1' })).body.error.code).toBe('STATUS_CHANGED');
      await act('approve');
      await act('delay', { expectedOn: addDays(todayLocal(), 5), reason: 'Waiting for the bank' });
      const { claim } = (await act('pay', { paidOn: todayLocal(), reference: 'NAB 9' })).body;
      expect(claim).toMatchObject({ status: 'paid', reference: 'NAB 9', expectedOn: null });
      expect(claim.events.map((e) => e.status)).toEqual(['submitted', 'approved', 'delayed', 'paid']);
      expect((await act('take-back', {}, worker)).body.error.code).toBe('STATUS_CHANGED');
      const { rows } = await query(`SELECT title FROM notifications WHERE user_id = $1 AND kind = 'pay' ORDER BY created_at`, [worker.userId]);
      expect(rows.map((r) => r.title)).toEqual(['Your claim "Screws" was approved', 'Your claim "Screws" will be paid later', 'Your claim "Screws" was paid']);
    });

    it('lets the worker fix a rejected claim and send it again', async () => {
      await act('reject', { reason: 'The photo is too dark' });
      expect((await act('take-back', {}, worker)).body.claim).toMatchObject({ status: 'draft', reason: null });
      expect((await act('submit', {}, worker)).body.claim.status).toBe('submitted');
    });

    it('moves a claim to another cost code, also after it was approved', async () => {
      await act('approve');
      const { items } = (await as(owner).get('/cost-codes')).body;
      const roofing = items.find((c) => c.code === '04').id;
      expect((await as(owner).put(`${url}/cost-code`, { costCodeId: roofing })).body.claim.costCodeId).toBe(roofing);
      expect((await costs()).lines).toMatchObject([{ code: '04', actual: '50.00' }]);
      const stranger = await signedIn(app, request);
      expect((await as(stranger).put(`${url}/cost-code`, { costCodeId: roofing })).status).toBe(404);
    });

    it('is only for the office of the same business', async () => {
      const stranger = await signedIn(app, request);
      expect((await act('approve', {}, worker)).status).toBe(403);
      expect((await act('approve', {}, stranger)).status).toBe(404);
    });
  });
});
