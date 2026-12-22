// Orders to suppliers (E4): numbering, copied prices, GST, drafts and who may see them
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { purchaseOrderPdf } from '../src/modules/orders/purchaseOrderPdf.js';
import { createTenant, signedIn } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    put: (url, body) => auth(request(app).put(V1 + url)).send(body),
    delete: (url) => auth(request(app).delete(V1 + url)),
  };
};
const tomorrow = addDays(todayLocal(), 1);

// A business with a supplier, two projects and three materials
async function setUp() {
  const tenantId = await createTenant();
  const api = as((await signedIn(app, request, { tenantId })).token);
  const supplier = (await api.post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier;
  const category = (await api.post('/material-categories', { name: 'Timber' })).body.items[0];
  const itemType = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0];
  const material = async (name, extra) =>
    (await api.post('/materials', { name, categoryId: category.id, itemTypeId: itemType.id, supplierId: supplier.id, ...extra })).body.material;
  const project = async (name) =>
    (await api.post('/projects', { name, street: '12 Banksia St', suburb: 'Paddington', state: 'QLD', postcode: '4064', startDate: '2026-11-01', targetEndDate: '2027-06-30' })).body.project;
  const [pine, strap, bolts] = [
    await material('90x45 pine', { unitPrice: '7.80' }),
    await material('Bracing strap', { unitPrice: '39.00', priceIncludesGst: true }),
    await material('Bolts'),
  ];
  const [lot12, lot9] = [await project('Lot 12 Banksia St'), await project('Lot 9 Ridge Rd')];
  const body = (extra) => ({
    supplierId: supplier.id, projectId: lot12.id, deliverOn: tomorrow, timeOfDay: 'morning',
    items: [{ materialId: pine.id, quantity: '120' }], ...extra,
  });
  return { tenantId, api, supplier, pine, strap, bolts, lot12, lot9, body, category, itemType };
}

let s;
beforeAll(async () => {
  s = await setUp();
});
afterAll(async () => {
  await pool.end();
});

describe('Orders (E4)', () => {
  let order;

  it('creates PO-0001 with GST worked out per line and unpriced items counted', async () => {
    const items = [{ materialId: s.pine.id, quantity: '120' }, { materialId: s.strap.id, quantity: 4 }, { materialId: s.bolts.id, quantity: '2.5' }];
    const res = await s.api.post('/orders', s.body({ items }));
    expect(res.status).toBe(201);
    order = res.body.order;
    expect(order).toMatchObject({
      number: 'PO-0001', status: 'draft', supplierEmail: 'orders@coastal.example', deliverOn: tomorrow, timeOfDay: 'morning',
      deliveryAddress: '12 Banksia St, Paddington QLD 4064', itemCount: 3, unpricedCount: 1,
      // pine 936.00 + 93.60 GST; strap 156.00 already includes 14.18 GST
      subtotal: '1077.82', gst: '107.78', total: '1185.60',
    });
    expect(order.items.map((i) => [i.name, i.quantity, i.lineTotal])).toEqual([
      ['90x45 pine', '120.00', '936.00'], ['Bracing strap', '4.00', '156.00'], ['Bolts', '2.50', null],
    ]);
  });

  it('gives every order its own number, even when many are saved at the same moment', async () => {
    const made = await Promise.all(Array.from({ length: 6 }, () => s.api.post('/orders', s.body())));
    expect(made.map((r) => r.body.order.number).sort()).toEqual(['PO-0002', 'PO-0003', 'PO-0004', 'PO-0005', 'PO-0006', 'PO-0007']);
    const other = await setUp();
    expect((await other.api.post('/orders', other.body())).body.order.number).toBe('PO-0001');
  });

  it('keeps the copied price when the material changes, until the draft is saved again', async () => {
    const { body: { order: draft } } = await s.api.post('/orders', s.body());
    const material = { name: '90x45 pine', categoryId: s.category.id, itemTypeId: s.itemType.id, supplierId: s.supplier.id };
    await s.api.put(`/materials/${s.pine.id}`, { ...material, unitPrice: '8.00' });
    expect((await s.api.get(`/orders/${draft.id}`)).body.order.subtotal).toBe('936.00');
    const saved = await s.api.put(`/orders/${draft.id}`, s.body({ timeOfDay: 'any' }));
    expect(saved.body.order).toMatchObject({ subtotal: '960.00', timeOfDay: 'any', number: draft.number });
    await s.api.put(`/materials/${s.pine.id}`, { ...material, unitPrice: '7.80' });
  });

  it('explains what is wrong with the form', async () => {
    const res = await s.api.post('/orders', { supplierId: '', projectId: '', deliverOn: '', items: [] });
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['deliverOn', 'items', 'projectId', 'supplierId']);
    const past = await s.api.post('/orders', s.body({ deliverOn: addDays(todayLocal(), -1) }));
    expect(past.body.error.fields).toHaveProperty('deliverOn');
    const zero = await s.api.post('/orders', s.body({ items: [{ materialId: s.pine.id, quantity: '0' }] }));
    expect(zero.body.error.fields).toHaveProperty(['items.0.quantity']);
    const twice = await s.api.post('/orders', s.body({ items: [{ materialId: s.pine.id, quantity: 1 }, { materialId: s.pine.id, quantity: 2 }] }));
    expect(twice.body.error.fields).toHaveProperty('items');
  });

  it('never mixes two businesses', async () => {
    const other = await setUp();
    expect((await other.api.get(`/orders/${order.id}`)).status).toBe(404);
    expect((await other.api.delete(`/orders/${order.id}`)).status).toBe(404);
    const mixed = await other.api.post('/orders', other.body({ supplierId: s.supplier.id, projectId: s.lot12.id }));
    expect(Object.keys(mixed.body.error.fields).sort()).toEqual(['projectId', 'supplierId']);
    const item = await other.api.post('/orders', other.body({ items: [{ materialId: s.pine.id, quantity: 1 }] }));
    expect(item.body.error.fields).toHaveProperty('items');
  });

  it('shows a supervisor only the orders of assigned projects', async () => {
    const supervisor = await signedIn(app, request, { tenantId: s.tenantId, role: 'supervisor' });
    const site = as(supervisor.token);
    expect((await site.get('/orders')).body.items).toEqual([]);
    expect((await site.post('/orders', s.body())).body.error.fields).toHaveProperty('projectId');
    await s.api.post(`/projects/${s.lot9.id}/assignments`, { userId: supervisor.userId, roleOnProject: 'supervisor' });
    const made = await site.post('/orders', s.body({ projectId: s.lot9.id }));
    expect(made.status).toBe(201);
    expect((await site.get('/orders')).body.items.map((o) => o.projectName)).toEqual(['Lot 9 Ridge Rd']);
    expect((await site.get(`/orders/${order.id}`)).status).toBe(404);
    const worker = as((await signedIn(app, request, { tenantId: s.tenantId, role: 'employee' })).token);
    expect((await worker.get('/orders')).status).toBe(403);
  });

  it('finds orders by number, supplier or project, and filters by status', async () => {
    const numbers = async (q) => (await s.api.get(`/orders?${q}`)).body.items.map((o) => o.number);
    expect(await numbers('q=po-0001')).toEqual(['PO-0001']);
    expect(await numbers('q=ridge')).toHaveLength(1);
    expect(await numbers('status=sent')).toEqual([]);
  });

  it('makes a purchase order PDF that keeps to its own business', async () => {
    const pdf = (api, id) => api.get(`/orders/${id}/pdf`).buffer(true).parse((res, done) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
    });
    const res = await pdf(s.api, order.id);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe('attachment; filename="PO-0001.pdf"');
    expect(res.body.subarray(0, 5).toString()).toBe('%PDF-');
    const other = await setUp();
    expect((await other.api.get(`/orders/${order.id}/pdf`)).status).toBe(404);
  });

  it('spreads a long order over numbered pages', async () => {
    const line = { name: 'Bolts M12', unit: 'box', quantity: '2.00', unitPrice: '10.00', priceIncludesGst: false, lineTotal: '20.00' };
    const file = await purchaseOrderPdf({
      order: { number: 'PO-0009', status: 'sent', projectName: 'Lot 12', deliverOn: tomorrow, timeOfDay: 'any', items: Array(60).fill(line), subtotal: '1200.00', gst: '120.00', total: '1320.00', unpricedCount: 0 },
      from: { businessName: 'Harbour Build Co' }, to: { businessName: 'Coastal Timber' }, issuedOn: todayLocal(),
    });
    expect(file.toString('latin1').match(/\/Type \/Page\b/g).length).toBeGreaterThan(1);
  });

  it('deletes a draft, but a sent order is locked and protects its project', async () => {
    const draft = (await s.api.post('/orders', s.body())).body.order;
    expect((await s.api.delete(`/orders/${draft.id}`)).status).toBe(204);
    await query(`UPDATE orders SET status = 'sent' WHERE id = $1`, [order.id]);
    expect((await s.api.put(`/orders/${order.id}`, s.body())).body.error.code).toBe('ORDER_SENT');
    expect((await s.api.delete(`/orders/${order.id}`)).status).toBe(422);
    expect((await s.api.delete(`/projects/${s.lot12.id}`)).body.error.code).toBe('PROJECT_HAS_ORDERS');
  });
});
