// Reports (1.12): the same numbers as each project's own budget, for all projects at once
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
const today = todayLocal();
let tenantId, owner, client, busy, quiet;
const project = async (name) => (await as(owner).post('/projects', { name, startDate: '2027-02-01', targetEndDate: '2027-08-30' })).body.project.id;

beforeAll(async () => {
  tenantId = await createTenant();
  await query(`UPDATE tenants SET abn = '51824753556', gst_registered = true WHERE id = $1`, [tenantId]);
  owner = await signedIn(app, request, { tenantId });
  client = await signedIn(app, request, { tenantId, role: 'client' });
  busy = await project('Zebra St'); // last by name, but over its target
  quiet = await project('Acacia St');
  const api = as(owner);
  await api.post(`/projects/${busy}/assignments`, { userId: client.userId });
  await api.put(`/projects/${busy}/budget`, { targetAmount: '1000', contractPrice: '2000' });

  // Two orders, one of them delivered, and a draft that does not count
  const supplierId = (await api.post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier.id;
  const categoryId = (await api.post('/material-categories', { name: 'Timber' })).body.items[0].id;
  const itemTypeId = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0].id;
  const materialId = (await api.post('/materials', { name: 'Pine', categoryId, itemTypeId, unitPrice: '100' })).body.material.id;
  const order = async (quantity) => (await api.post('/orders', { supplierId, projectId: busy, deliverOn: addDays(today, 1), items: [{ materialId, quantity }] })).body.order.id;
  const [a, b] = [await order(10), await order(5)];
  await order(99);
  await query(`UPDATE orders SET status = 'sent', sent_at = now() WHERE id = ANY($1::uuid[])`, [[a, b]]);
  await api.put(`/orders/${b}/delivery`, { deliveredOn: today, items: [{ materialId, received: 5, damaged: 0 }] });

  // Two approved variations, so a wrong join would count the orders twice
  for (const costAmount of ['100', '200']) {
    const { id } = (await api.post('/variations', { projectId: busy, title: 'Extra window', description: 'One more window' })).body.variation;
    const { pricedAt } = (await api.put(`/variations/${id}/price`, { costAmount, markupPct: '10', extraDays: '0' })).body.variation;
    await api.post(`/variations/${id}/approve`, { pricedAt, reason: 'Signed on site' });
  }

  // One invoice paid, one overdue, one cancelled, one still a draft
  const invoice = async (amounts) => (await api.post('/invoices', { projectId: busy, clientId: client.userId, dueOn: today, lines: amounts.map((amount) => ({ description: 'Work', amount })) })).body.invoice.id;
  const [paid, late, wrong] = [await invoice(['300', '100']), await invoice(['50']), await invoice(['999'])];
  await invoice(['777']);
  for (const id of [paid, late, wrong]) await api.post(`/invoices/${id}/issue`);
  await api.post(`/invoices/${paid}/paid`, { paidOn: today });
  await api.post(`/invoices/${wrong}/cancel`, { reason: 'Wrong amount' });
  await query(`UPDATE invoices SET issued_on = $2, due_on = $2 WHERE id = $1`, [late, addDays(today, -1)]);
});
afterAll(() => pool.end());

describe('Project report (1.12)', () => {
  it('shows the money of every project, the ones over target first, and totals that match', async () => {
    const { items, totals, withoutBudget } = (await as(owner).get('/reports/projects')).body;
    expect(items.map((p) => p.name)).toEqual(['Zebra St', 'Acacia St']);
    expect(items[0]).toMatchObject({ target: '1300.00', contractPrice: '2330.00', committed: '1500.00', actual: '500.00', invoiced: '450.00', paid: '400.00', overdue: '50.00', over: true, progressPct: 0 });
    expect(items[1]).toMatchObject({ target: null, contractPrice: null, committed: '0.00', invoiced: '0.00', over: false });
    expect(totals).toEqual({ target: '1300.00', contractPrice: '2330.00', committed: '1500.00', actual: '500.00', invoiced: '450.00', paid: '400.00', overdue: '50.00' });
    expect(withoutBudget).toBe(1);
  });

  it('gives the same numbers as the project’s own budget page', async () => {
    const { budget, costs } = (await as(owner).get(`/projects/${busy}/budget`)).body;
    const row = (await as(owner).get('/reports/projects')).body.items.find((p) => p.id === busy);
    expect([row.target, row.contractPrice, row.committed, row.actual]).toEqual([budget.revisedTarget, budget.revisedContractPrice, costs.committedAmount, costs.actualAmount]);
  });

  it('leaves out closed projects unless asked', async () => {
    await query(`UPDATE projects SET status = 'closed', closed_at = now() WHERE id = $1`, [quiet]);
    expect((await as(owner).get('/reports/projects')).body.items).toHaveLength(1);
    expect((await as(owner).get('/reports/projects?closed=1')).body.items).toHaveLength(2);
  });

  it('is for the owner and Office Admin, and only shows their own business', async () => {
    expect((await as(await signedIn(app, request)).get('/reports/projects')).body.items).toEqual([]);
    expect((await as(await signedIn(app, request, { tenantId, role: 'office_admin' })).get('/reports/projects')).status).toBe(200);
    for (const role of ['supervisor', 'employee', 'client']) {
      expect((await as(await signedIn(app, request, { tenantId, role })).get('/reports/projects')).status).toBe(403);
    }
  });
});
