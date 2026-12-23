// Project budgets (1.11, CR-07): one per project, split by cost code, money exact to the cent
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(`/api/v1${url}`)),
    post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body),
    put: (url, body) => auth(request(app).put(`/api/v1${url}`)).send(body),
  };
};
async function newProject(login, name = '12 Banksia St') {
  const res = await as(login).post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' });
  return res.body.project.id;
}

let tenantId;
let owner;
let codes;
beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  codes = (await as(owner).post('/cost-codes/starter')).body.items;
});
afterAll(async () => {
  await pool.end();
});
const line = (code, targetAmount, list = codes) => ({ costCodeId: list.find((c) => c.code === code).id, targetAmount });

describe('Project budgets (1.11, CR-07)', () => {
  it('starts empty, then saves a budget and works out the totals', async () => {
    const id = await newProject(owner);
    const empty = await as(owner).get(`/projects/${id}/budget`);
    expect(empty.body).toMatchObject({ project: { id, name: '12 Banksia St' }, budget: null });

    const res = await as(owner).put(`/projects/${id}/budget`, {
      targetAmount: '$642,000', contractPrice: '720000', contingencyPct: '5',
      lines: [line('03', '96,000.10'), line('01', '38000.20'), line('09', ''), line('02', '0')],
    });
    expect(res.status).toBe(200);
    expect(res.body.budget).toMatchObject({
      targetAmount: '642000.00', contractPrice: '720000.00', contingencyPct: 5, contingencyAmount: '32100.00',
      expectedProfit: '45900.00', splitAmount: '134000.30', unsplitAmount: '507999.70',
    });
    expect(res.body.budget.lines.map((l) => `${l.code} ${l.name} ${l.targetAmount}`)).toEqual(['01 Site works 38000.20', '03 Frame 96000.10']);
  });

  it('changes the budget and writes what changed to the activity log', async () => {
    const id = await newProject(owner, 'Log site');
    await as(owner).put(`/projects/${id}/budget`, { targetAmount: '1000', lines: [line('01', '400')] });
    const res = await as(owner).put(`/projects/${id}/budget`, { targetAmount: '1200', lines: [line('02', '500')] });
    expect(res.body.budget).toMatchObject({ targetAmount: '1200.00', contractPrice: null, expectedProfit: null, unsplitAmount: '700.00' });
    expect(res.body.budget.lines).toHaveLength(1);
    const log = (await as(owner).get('/audit?type=budget&q=log%20site')).body.items;
    expect(log.map((i) => i.summary)).toEqual(['Changed the budget of Log site', 'Set the budget of Log site']);
    expect(log[0].before).toEqual({ target: '1000.00', split: '01 Site works 400.00' });
    expect(log[0].after).toEqual({ target: '1200.00', split: '02 Slab 500.00' });
  });

  it('refuses a split above the target, but accepts one that matches to the cent', async () => {
    const id = await newProject(owner);
    const lines = [line('01', '0.10'), line('02', '0.20')];
    const over = await as(owner).put(`/projects/${id}/budget`, { targetAmount: '0.29', lines });
    expect(over.status).toBe(400);
    expect(over.body.error.fields.targetAmount).toMatch(/\$0\.01 more/);
    const exact = await as(owner).put(`/projects/${id}/budget`, { targetAmount: '0.30', lines });
    expect(exact.body.budget.unsplitAmount).toBe('0.00');
  });

  it('shows a message on each wrong field', async () => {
    const id = await newProject(owner);
    const res = await as(owner).put(`/projects/${id}/budget`, { targetAmount: '', contractPrice: '-5', contingencyPct: '80', lines: [line('01', 'abc')] });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['contingencyPct', 'contractPrice', 'lines.0.targetAmount', 'targetAmount']);
    const twice = await as(owner).put(`/projects/${id}/budget`, { targetAmount: '10', lines: [line('01', '1'), line('01', '2')] });
    expect(twice.body.error.fields.lines).toMatch(/once/);
  });

  it('keeps an archived cost code it already uses, but refuses to add one', async () => {
    const extra = (await as(owner).post('/cost-codes', { code: '50', name: 'Pool' })).body.items;
    const [used, unused] = [await newProject(owner), await newProject(owner)];
    const body = { targetAmount: '900', lines: [line('50', '300', extra)] };
    await as(owner).put(`/projects/${used}/budget`, body);
    await as(owner).post(`/cost-codes/${body.lines[0].costCodeId}/archive`);
    expect((await as(owner).put(`/projects/${used}/budget`, { ...body, targetAmount: '950' })).status).toBe(200);
    expect((await as(owner).put(`/projects/${unused}/budget`, body)).status).toBe(400);
  });

  it('is read-only once the project is closed', async () => {
    const id = await newProject(owner);
    await as(owner).put(`/projects/${id}/budget`, { targetAmount: '100' });
    await query(`UPDATE projects SET status = 'closed', closed_at = now() WHERE id = $1`, [id]);
    expect((await as(owner).put(`/projects/${id}/budget`, { targetAmount: '200' })).status).toBe(422);
    expect((await as(owner).get(`/projects/${id}/budget`)).body.budget.targetAmount).toBe('100.00');
  });

  it('hides budgets from other businesses and from every other role', async () => {
    const id = await newProject(owner);
    const other = await signedIn(app, request);
    expect((await as(other).get(`/projects/${id}/budget`)).status).toBe(404);
    expect((await as(other).put(`/projects/${id}/budget`, { targetAmount: '1' })).status).toBe(404);
    // Another business's cost code is refused too
    const mine = await newProject(other);
    expect((await as(other).put(`/projects/${mine}/budget`, { targetAmount: '10', lines: [line('01', '1')] })).status).toBe(400);

    const admin = await signedIn(app, request, { tenantId, role: 'office_admin' });
    expect((await as(admin).put(`/projects/${id}/budget`, { targetAmount: '5' })).status).toBe(200);
    for (const role of ['supervisor', 'employee', 'client']) {
      const login = await signedIn(app, request, { tenantId, role });
      await as(owner).post(`/projects/${id}/assignments`, { userId: login.userId });
      expect((await as(login).get(`/projects/${id}/budget`)).status).toBe(403);
    }
  });
});

describe('Committed and actual from orders (E9)', () => {
  const today = todayLocal();
  let login, project, supplier, pine, strap, bolts, own;
  beforeAll(async () => {
    login = await signedIn(app, request);
    own = (await as(login).post('/cost-codes/starter')).body.items;
    project = await newProject(login, 'Cost site');
    supplier = (await as(login).post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier.id;
    const categoryId = (await as(login).post('/material-categories', { name: 'Timber' })).body.items[0].id;
    const itemTypeId = (await as(login).post('/item-types', { name: 'Length', unit: 'm' })).body.items[0].id;
    const material = async (name, extra) => (await as(login).post('/materials', { name, categoryId, itemTypeId, ...extra })).body.material.id;
    pine = await material('Pine', { unitPrice: '7.80' });
    strap = await material('Strap', { unitPrice: '39.00', priceIncludesGst: true });
    bolts = await material('Bolts');
  });
  const idOf = (code) => own.find((c) => c.code === code).id;
  async function newOrder(costCodeId, items, status = 'sent', projectId = project) {
    const res = await as(login).post('/orders', { supplierId: supplier, projectId, costCodeId, deliverOn: addDays(today, 1), items });
    expect(res.status).toBe(201);
    await query('UPDATE orders SET status = $2 WHERE id = $1', [res.body.order.id, status]);
    return res.body.order;
  }
  const costs = async () => (await as(login).get(`/projects/${project}/budget`)).body.costs;
  const lineOf = (c, code) => c.lines.find((l) => l.code === code);

  it('commits an order when it is sent, and makes it actual when it is delivered, counting only what arrived', async () => {
    expect(await costs()).toEqual({ committedAmount: '0.00', actualAmount: '0.00', claimedAmount: '0.00', unpricedOrders: 0, lines: [] });
    const order = await newOrder(idOf('03'), [{ materialId: pine, quantity: 120 }, { materialId: strap, quantity: 4 }], 'draft');
    expect(order).toMatchObject({ costCodeId: idOf('03'), costCode: '03 Frame' });
    expect((await costs()).lines).toEqual([]); // a draft is only a plan

    await query(`UPDATE orders SET status = 'sent' WHERE id = $1`, [order.id]);
    expect(lineOf(await costs(), '03')).toMatchObject({ committed: order.subtotal, actual: '0.00' }); // 936.00 + 141.82

    await as(login).put(`/orders/${order.id}/delivery`, { deliveredOn: today, items: [{ materialId: pine, received: 100, damaged: 5 }, { materialId: strap, received: 4, damaged: 0 }] });
    expect(lineOf(await costs(), '03')).toMatchObject({ committed: '921.82', actual: '921.82' }); // 780.00 + 141.82

    // Undoing the delivery takes it back out of actual
    await as(login).post(`/orders/${order.id}/status`, { action: 'undo' });
    expect(await costs()).toMatchObject({ committedAmount: '1077.82', actualAmount: '0.00' });
  });

  it('keeps orders without a cost code apart, and follows a changed code', async () => {
    const order = await newOrder('', [{ materialId: pine, quantity: 10 }, { materialId: bolts, quantity: 5 }]);
    expect(order.costCode).toBeNull();
    let now = await costs();
    expect(now.lines.find((l) => l.costCodeId === null)).toMatchObject({ committed: '78.00', orderCount: 1 });
    expect(now.unpricedOrders).toBe(1);

    const res = await as(login).put(`/orders/${order.id}/cost-code`, { costCodeId: idOf('02') });
    expect(res.body.order).toMatchObject({ status: 'sent', costCode: '02 Slab' });
    now = await costs();
    expect(now.lines.some((l) => l.costCodeId === null)).toBe(false);
    expect(lineOf(now, '02').committed).toBe('78.00');
    const log = (await as(login).get('/audit?type=order')).body.items[0];
    expect(log).toMatchObject({ before: { costCode: null }, after: { costCode: '02 Slab' } });
  });

  it('refuses a cost code that is archived or belongs to another business, and a closed project', async () => {
    const order = await newOrder(null, [{ materialId: pine, quantity: 1 }]);
    await as(login).post(`/cost-codes/${idOf('14')}/archive`);
    for (const costCodeId of [idOf('14'), codes[0].id]) {
      expect((await as(login).put(`/orders/${order.id}/cost-code`, { costCodeId })).status).toBe(400);
      const created = await as(login).post('/orders', { supplierId: supplier, projectId: project, costCodeId, deliverOn: addDays(today, 1), items: [{ materialId: pine, quantity: 1 }] });
      expect(created.body.error.fields.costCodeId).toMatch(/your list/);
    }
    const closed = await newProject(login, 'Closed site');
    const old = await newOrder(null, [{ materialId: pine, quantity: 1 }], 'sent', closed);
    await query(`UPDATE projects SET status = 'closed', closed_at = now() WHERE id = $1`, [closed]);
    expect((await as(login).put(`/orders/${old.id}/cost-code`, { costCodeId: idOf('03') })).status).toBe(422);
    // A supervisor can only touch orders of assigned projects
    const site = await signedIn(app, request, { tenantId: login.tenantId, role: 'supervisor' });
    await openOrders(login.tenantId, site.userId); // on another project
    expect((await as(site).put(`/orders/${order.id}/cost-code`, { costCodeId: idOf('03') })).status).toBe(404);
  });
});
