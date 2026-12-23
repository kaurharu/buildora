// Expenses of a subcontractor (H8): paid on their own or on a progress claim, never twice
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, giveDocuments, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
let main; let sub; let mainId; let subId; let painter; let projectId; let jobId;
beforeAll(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: 'Bright Painting' });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  await query(`UPDATE tenants SET abn = '51824753556', gst_registered = true WHERE id = $1`, [subId]);
  await main.post('/subcontractors', { contractorId: subId });
  await giveDocuments(mainId, subId);
  painter = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter').id;
});
beforeEach(async () => {
  projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  jobId = (await main.post(`/projects/${projectId}/work-packages`, { tradeId: painter, subcontractorId: subId, scope: 'Walls', agreedPrice: '1000', retentionPct: '10' })).body.workPackage.id;
  await main.post(`/work-packages/${jobId}/send`);
  await sub.post(`/jobs-for-others/${jobId}/accept`, { sentAt: (await sub.get(`/jobs-for-others/${jobId}`)).body.job.sentAt });
  await sub.post(`/jobs-for-others/${jobId}/start`);
});
afterAll(async () => { await pool.end(); });

const body = (more = {}) => ({ spentOn: todayLocal(), description: 'White paint', amount: '110', gstAmount: '10', payWith: 'claim', ...more });
const alone = { payWith: 'separate', paymentDetails: 'BSB 000-000 Acc 1' };
async function addReceipt(id) {
  const { fileId, upload } = (await sub.post(`/job-expenses/${id}/receipts`, { fileName: 'receipt.jpg', mimeType: 'image/jpeg', sizeBytes: 100 })).body;
  await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(100), 'image/jpeg');
  return sub.post(`/job-expenses/${id}/receipts/${fileId}/confirm`);
}
async function expense(more) {
  const { id } = (await sub.post(`/job-expenses/job/${jobId}`, body(more))).body.expense;
  await addReceipt(id);
  await sub.post(`/job-expenses/${id}/send`);
  return id;
}
const claim = (percentDone, total) => sub.post('/progress-claims', { jobId, kind: 'progress', percentDone, total, dueOn: addDays(todayLocal(), 14), paymentDetails: 'BSB 000-000' });
const statusOf = async (id) => (await sub.get(`/job-expenses/${id}`)).body.expense.status;
const costs = async () => {
  const c = (await main.get(`/projects/${projectId}/budget`)).body.costs;
  return [Number(c.committedAmount), Number(c.actualAmount)];
};

describe('Expenses of a subcontractor (H8)', () => {
  it('are private until they are sent, and need a receipt', async () => {
    const { id } = (await sub.post(`/job-expenses/job/${jobId}`, body(alone))).body.expense;
    expect((await main.get(`/job-expenses/${id}`)).status).toBe(404);
    expect((await sub.post(`/job-expenses/${id}/send`)).body.error.code).toBe('RECEIPT_MISSING');
    await addReceipt(id);
    expect((await sub.post(`/job-expenses/${id}/send`)).body.expense.status).toBe('submitted');
    const seen = (await main.get(`/job-expenses/${id}`)).body.expense;
    expect(seen).toMatchObject({ mine: false, subName: 'Bright Painting', receipts: [{ name: 'receipt.jpg', url: expect.any(String) }] });
    expect((await main.get('/notifications')).body.items[0].title).toBe('Expense from Bright Painting');
    expect((await sub.put(`/job-expenses/${id}`, body(alone))).body.error.code).toBe('EXPENSE_SENT');
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/job-expenses/${id}`)).status).toBe(404);
    expect((await main.post(`/job-expenses/job/${jobId}`, body())).status).toBe(404);
  });

  it('are paid on their own with the usual steps, on top of the agreed price', async () => {
    const id = await expense(alone);
    expect(await costs()).toEqual([1000, 0]);
    expect((await sub.post(`/job-expenses/${id}/approve`, {})).status).toBe(404);
    await main.post(`/job-expenses/${id}/approve`, {});
    expect(await costs()).toEqual([1100, 100]);
    const paid = await main.post(`/job-expenses/${id}/pay`, { paidOn: todayLocal(), reference: 'R-9' });
    expect(paid.body.expense).toMatchObject({ status: 'paid', reference: 'R-9', events: [{ status: 'submitted' }, { status: 'approved' }, { status: 'paid' }] });
    expect((await sub.get('/notifications')).body.items.map((n) => n.title)).toContain('Your expense "White paint" was paid');
    expect((await sub.post(`/job-expenses/${id}/take-back`)).body.error.code).toBe('STATUS_CHANGED');
  });

  it('go on the next claim without retention, and never get paid on their own as well', async () => {
    const id = await expense();
    expect(await statusOf(id)).toBe('ready');
    expect((await main.get(`/job-expenses/${id}`)).status).toBe(404);
    expect((await sub.get(`/progress-claims/job/${jobId}`)).body.next.expenses).toEqual([{ id, description: 'White paint', amount: '100.00' }]);
    expect((await claim(50, '495.00')).body.error.code).toBe('CLAIM_CHANGED'); // the total without the paint
    const sent = (await claim(50, '605.00')).body.claim; // 500 - 50 + 100, plus 10% GST
    expect(sent).toMatchObject({ workAmount: '500.00', retentionAmount: '50.00', subtotal: '550.00', expenseLines: [{ description: 'White paint', amount: '100.00' }] });
    expect(await statusOf(id)).toBe('included');
    expect((await main.get(`/job-expenses/${id}`)).body.expense).toMatchObject({ claimNumber: 'PC-1', receipts: [{ name: 'receipt.jpg' }] });
    expect((await main.post(`/job-expenses/${id}/approve`, {})).status).toBe(404);
    expect((await main.get('/job-expenses')).body.items.map((e) => e.id)).not.toContain(id);
    expect((await sub.post(`/job-expenses/${id}/take-back`)).body.error.code).toBe('EXPENSE_ON_CLAIM');

    await main.post(`/progress-claims/${sent.id}/approve`, {});
    expect(await costs()).toEqual([1100, 550]); // 450 of the work and 100 of paint are spent
    expect((await sub.get(`/progress-claims/job/${jobId}`)).body.summary).toMatchObject({ claimed: '500.00', approved: '450.00' });
  });

  it('come back when the claim is rejected or withdrawn', async () => {
    const id = await expense();
    const first = (await claim(50, '605.00')).body.claim.id;
    await sub.post(`/progress-claims/${first}/withdraw`);
    expect(await statusOf(id)).toBe('ready');
    const second = (await claim(50, '605.00')).body.claim.id;
    await main.post(`/progress-claims/${second}/reject`, { reason: 'Too early' });
    expect(await statusOf(id)).toBe('ready');
    expect((await sub.get(`/progress-claims/${second}`)).body.claim.expenseLines).toHaveLength(1); // the claim keeps its story
  });

  it('ask for the full price when the business is not registered for GST', async () => {
    await expense();
    await query('UPDATE tenants SET gst_registered = false WHERE id = $1', [subId]);
    expect((await claim(50, '560.00')).body.claim).toMatchObject({ gst: '0.00', expenseLines: [{ amount: '110.00' }] });
    await query('UPDATE tenants SET gst_registered = true WHERE id = $1', [subId]);
  });

  it('cannot wait for a claim that will never come', async () => {
    const { id: claimId } = (await claim(100, '990.00')).body.claim;
    const { id } = (await sub.post(`/job-expenses/job/${jobId}`, body())).body.expense;
    await addReceipt(id);
    expect((await sub.post(`/job-expenses/${id}/send`)).body.error.code).toBe('NO_MORE_CLAIMS');
    await sub.put(`/job-expenses/${id}`, body(alone));
    expect((await sub.post(`/job-expenses/${id}/send`)).body.expense.status).toBe('submitted');
    expect((await main.get(`/progress-claims/${claimId}`)).body.claim.expenseLines).toEqual([]);
  });

  it('can be taken back, changed and deleted, and shows a message on each wrong field', async () => {
    const id = await expense(alone);
    expect((await sub.post(`/job-expenses/${id}/take-back`)).body.expense.status).toBe('draft');
    expect((await sub.put(`/job-expenses/${id}`, body({ ...alone, amount: '220', gstAmount: '20' }))).body.expense.amount).toBe('220.00');
    expect((await sub.del(`/job-expenses/${id}`)).status).toBe(204);
    const wrong = async (more) => Object.keys((await sub.post(`/job-expenses/job/${jobId}`, body(more))).body.error.fields).sort();
    expect(await wrong({ payWith: 'separate' })).toEqual(['paymentDetails']);
    expect(await wrong({ gstAmount: '11', spentOn: addDays(todayLocal(), 1) })).toEqual(['gstAmount', 'spentOn']);
  });
});
