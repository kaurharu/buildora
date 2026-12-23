// Supplier prices over time (E10): where prices come from, comparing without GST, and who may see them
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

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
const today = todayLocal();

let s;
beforeAll(async () => {
  const tenantId = await createTenant();
  const api = as((await signedIn(app, request, { tenantId })).token);
  const supplier = async (businessName) => (await api.post('/suppliers', { businessName, email: 'x@example.com' })).body.supplier;
  const [coastal, city] = [await supplier('Coastal Timber'), await supplier('City Timber')];
  const category = (await api.post('/material-categories', { name: 'Timber' })).body.items[0];
  const itemType = (await api.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0];
  const project = (await api.post('/projects', { name: 'Lot 12', street: '12 Banksia St', suburb: 'Paddington', state: 'QLD', postcode: '4064', startDate: '2026-11-01', targetEndDate: '2027-06-30' })).body.project;
  const base = { categoryId: category.id, itemTypeId: itemType.id, supplierId: coastal.id };
  const material = async (name, extra) => (await api.post('/materials', { ...base, name, ...extra })).body.material;
  // An order that went out some days ago
  const order = async (materialId, daysAgo, status = 'sent') => {
    const { order: o } = (await api.post('/orders', { supplierId: coastal.id, projectId: project.id, deliverOn: addDays(today, 1), timeOfDay: 'any', items: [{ materialId, quantity: '10' }] })).body;
    if (status !== 'draft') await query(`UPDATE orders SET status = $2, sent_at = now() - make_interval(days => $3) WHERE id = $1`, [o.id, status, daysAgo]);
    return o;
  };
  s = { tenantId, api, coastal, city, itemType, base, material, order };
});
afterAll(() => pool.end());

describe('Supplier price history', () => {
  it('keeps every price of the library, but only when it really changed', async () => {
    const m = await s.material('Pine', { unitPrice: '7.80' });
    const save = (extra) => s.api.put(`/materials/${m.id}`, { ...s.base, name: 'Pine', ...extra });
    await save({ unitPrice: '7.80', notes: 'Only a note' });
    await save({ unitPrice: '8.80', priceIncludesGst: true });
    const { items } = (await s.api.get(`/materials/${m.id}/prices`)).body;
    expect(items.map((i) => [i.source, Number(i.price), i.supplierName, i.unit])).toEqual([
      ['library', 8, 'Coastal Timber', 'm'], // 8.80 incl. GST is 8.00 without
      ['library', 7.8, 'Coastal Timber', 'm'],
    ]);
  });

  it('works out the usual price from sent orders of the last 12 months, never from drafts', async () => {
    const m = await s.material('Oak', { unitPrice: '10.00' });
    const first = await s.order(m.id, 30);
    await s.api.put(`/materials/${m.id}`, { ...s.base, name: 'Oak', unitPrice: '13.20', priceIncludesGst: true });
    await s.order(m.id, 5);
    await s.api.put(`/materials/${m.id}`, { ...s.base, name: 'Oak', unitPrice: '99.00' });
    await s.order(m.id, 400);
    await s.order(m.id, 0, 'draft');
    const { usual, items } = (await s.api.get(`/materials/${m.id}/prices`)).body;
    expect(usual).toEqual({ price: '11.0000', orders: 2 });
    expect(items.filter((i) => i.source === 'order')).toHaveLength(3); // the old one stays in the history
    expect(items.find((i) => i.orderId === first.id)).toMatchObject({ orderNumber: first.number, price: '10.0000' });
  });

  it('compares the newest price of each supplier, cheapest first', async () => {
    const m = await s.material('Ash', { unitPrice: '10.00' });
    const quote = (extra) => s.api.post(`/materials/${m.id}/prices`, { supplierId: s.city.id, unitPrice: '9.90', priceIncludesGst: true, day: today, ...extra });
    await quote({ unitPrice: '5.00', day: addDays(today, -60) });
    const added = await quote({ note: 'On the phone' });
    expect(added.status).toBe(201);
    expect(added.body.offers.map((o) => [o.supplierName, Number(o.price)])).toEqual([['City Timber', 9], ['Coastal Timber', 10]]);

    const all = (await s.api.get('/materials/price-benchmarks')).body.items;
    expect(all.find((b) => b.materialId === m.id).offers).toHaveLength(2);

    // A price per metre says nothing about a price per pack
    const pack = (await s.api.post('/item-types', { name: 'Pack', unit: 'pack' })).body.items.find((t) => t.unit === 'pack');
    await s.api.put(`/materials/${m.id}`, { ...s.base, name: 'Ash', itemTypeId: pack.id, unitPrice: '90.00' });
    const after = (await s.api.get(`/materials/${m.id}/prices`)).body;
    expect(after.offers.map((o) => Number(o.price))).toEqual([90]);
    expect(after.items).toHaveLength(4);
  });

  it('checks a typed price, and only deletes typed prices', async () => {
    const m = await s.material('Elm', { unitPrice: '10.00' });
    const url = `/materials/${m.id}/prices`;
    const bad = await s.api.post(url, { supplierId: s.city.id, unitPrice: '', day: addDays(today, 1) });
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['day', 'unitPrice']);
    const { items } = (await s.api.post(url, { supplierId: s.city.id, unitPrice: '9', day: today })).body;
    const find = (source) => items.find((i) => i.source === source).id;
    expect((await s.api.delete(`${url}/${find('library')}`)).status).toBe(404);
    expect((await s.api.delete(`${url}/${find('quote')}`)).body.items).toHaveLength(1);
  });

  it('lets a supervisor see the hints but not the history, and hides other businesses', async () => {
    const m = await s.material('Fir', { unitPrice: '10.00' });
    const person = await signedIn(app, request, { tenantId: s.tenantId, role: 'supervisor' });
    await openOrders(s.tenantId, person.userId);
    const supervisor = as(person.token);
    expect((await supervisor.get('/materials/price-benchmarks')).status).toBe(200);
    expect((await supervisor.get(`/materials/${m.id}/prices`)).status).toBe(403);
    const other = as((await signedIn(app, request, { tenantId: await createTenant() })).token);
    expect((await other.get('/materials/price-benchmarks')).body.items).toEqual([]);
    expect((await other.get(`/materials/${m.id}/prices`)).status).toBe(404);
    expect((await other.post(`/materials/${m.id}/prices`, { supplierId: s.city.id, unitPrice: '1', day: today })).status).toBe(404);
  });
});
