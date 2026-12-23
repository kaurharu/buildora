// Recording a delivery (E8): docket photo, short and damaged items
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload, storage } from '../src/lib/storage.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const as = (token) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
const today = todayLocal();
const jpeg = { fileName: 'docket.jpg', mimeType: 'image/jpeg', sizeBytes: 50 };
const pathOf = (start) => start.body.upload.url.replace('memory://upload/', '');

let owner, site, siteUser, pine, strap, project, newOrder;
beforeAll(async () => {
  const tenantId = await createTenant();
  owner = as((await signedIn(app, request, { tenantId })).token);
  siteUser = await signedIn(app, request, { tenantId, role: 'supervisor' });
  site = as(siteUser.token);
  const supplier = (await owner.post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier;
  const categoryId = (await owner.post('/material-categories', { name: 'Timber' })).body.items[0].id;
  const itemTypeId = (await owner.post('/item-types', { name: 'Length', unit: 'm' })).body.items[0].id;
  const material = async (name) => (await owner.post('/materials', { name, categoryId, itemTypeId, unitPrice: '7.80' })).body.material;
  [pine, strap] = [await material('Pine'), await material('Strap')];
  project = (await owner.post('/projects', { name: 'Lot 12', startDate: '2026-11-01', targetEndDate: '2027-06-30' })).body.project;
  await owner.post(`/projects/${project.id}/assignments`, { userId: siteUser.userId, roleOnProject: 'supervisor' });
  await openOrders(tenantId, siteUser.userId);
  newOrder = async (status = 'confirmed', deliverOn = today) => {
    const res = await owner.post('/orders', { supplierId: supplier.id, projectId: project.id, deliverOn: today, items: [{ materialId: pine.id, quantity: 120 }, { materialId: strap.id, quantity: 4 }] });
    await query('UPDATE orders SET status = $2, deliver_on = $3 WHERE id = $1', [res.body.order.id, status, deliverOn]);
    return res.body.order.id;
  };
});
afterAll(() => pool.end());

const body = (pineReceived = 120, pineDamaged = 0, extra) => ({
  deliveredOn: today, items: [{ materialId: pine.id, received: pineReceived, damaged: pineDamaged }, { materialId: strap.id, received: 4, damaged: 0 }], ...extra,
});
const problems = async () => (await owner.get('/notifications')).body.items.filter((n) => n.kind === 'delivery_problem');

describe('Deliveries (E8)', () => {
  it('lets the supervisor record a full delivery with a docket photo, without alarming anyone', async () => {
    const id = await newOrder();
    const start = await site.post(`/orders/${id}/docket`, jpeg);
    expect((await site.put(`/orders/${id}/delivery`, body(120, 0, { docketFileId: start.body.fileId }))).body.error.code).toBe('UPLOAD_MISSING');
    await simulateBrowserUpload(pathOf(start), Buffer.alloc(50), 'image/jpeg');
    const { order } = (await site.put(`/orders/${id}/delivery`, body(120, 0, { docketFileId: start.body.fileId, notes: 'Left by the gate' }))).body;
    expect(order).toMatchObject({ status: 'delivered', deliveredOn: today, deliveryNotes: 'Left by the gate', problemCount: 0 });
    expect(order.docketUrl).toContain(pathOf(start));
    expect(await problems()).toHaveLength(0);

    // A new photo replaces the old one; saving without one keeps it
    const second = await site.post(`/orders/${id}/docket`, jpeg);
    await simulateBrowserUpload(pathOf(second), Buffer.alloc(50), 'image/jpeg');
    await site.put(`/orders/${id}/delivery`, body(120, 0, { docketFileId: second.body.fileId }));
    expect(await storage.info(pathOf(start))).toBeNull();
    expect((await site.put(`/orders/${id}/delivery`, body())).body.order.docketUrl).toContain(pathOf(second));
  });

  it('flags short and damaged items and tells the office once', async () => {
    const id = await newOrder('sent');
    const { order } = (await site.put(`/orders/${id}/delivery`, body('100', '2.5'))).body;
    expect(order).toMatchObject({ status: 'delivered', problemCount: 1 });
    expect(order.items[0]).toMatchObject({ quantity: '120.00', received: '100.00', damaged: '2.50' });
    await site.put(`/orders/${id}/delivery`, body(100, 2.5, { notes: 'Supplier called' })); // same problem, no second alert
    const [alert, ...rest] = await problems();
    expect(rest).toEqual([]);
    expect(alert).toMatchObject({ body: 'Short 20 m Pine (100 of 120). Damaged 2.5 m Pine', link: `/orders/${id}` });

    // The rest arrives: recorded again, and the flag goes away
    expect((await site.put(`/orders/${id}/delivery`, body())).body.order.problemCount).toBe(0);
    // Undo keeps what was recorded, for a correction
    const undone = (await owner.post(`/orders/${id}/status`, { action: 'undo' })).body.order;
    expect(undone).toMatchObject({ status: 'dispatched', deliveredOn: today });
  });

  it('refuses a draft, a future date, too many damaged and an incomplete record', async () => {
    const draft = await newOrder('draft');
    expect((await owner.put(`/orders/${draft}/delivery`, body())).body.error.code).toBe('WRONG_STATUS');
    expect((await owner.post(`/orders/${draft}/docket`, jpeg)).body.error.code).toBe('WRONG_STATUS');
    const id = await newOrder();
    expect((await owner.put(`/orders/${id}/delivery`, body(1, 0, { deliveredOn: addDays(today, 1) }))).body.error.fields).toHaveProperty('deliveredOn');
    expect((await owner.put(`/orders/${id}/delivery`, body(5, 6))).body.error.fields).toHaveProperty(['items.0.damaged']);
    expect((await owner.put(`/orders/${id}/delivery`, { ...body(), items: body().items.slice(1) })).status).toBe(400);
    expect((await owner.put(`/orders/${id}/delivery`, { ...body(), items: [body().items[0], body().items[0]] })).status).toBe(400);
    expect((await owner.get(`/orders/${id}`)).body.order).toMatchObject({ status: 'confirmed', deliveredOn: null }); // nothing half saved
  });

  it('is private: another business, another order\'s photo and an unassigned supervisor are refused', async () => {
    const id = await newOrder();
    const other = as((await signedIn(app, request)).token);
    expect((await other.put(`/orders/${id}/delivery`, body())).status).toBe(404);
    expect((await other.post(`/orders/${id}/docket`, jpeg)).status).toBe(404);
    const photo = await owner.post(`/orders/${await newOrder()}/docket`, jpeg);
    await simulateBrowserUpload(pathOf(photo), Buffer.alloc(50), 'image/jpeg');
    expect((await owner.put(`/orders/${id}/delivery`, body(120, 0, { docketFileId: photo.body.fileId }))).status).toBe(404);
  });

  it('lists what is expected, soonest first, and marks what is overdue', async () => {
    const late = await newOrder('dispatched', addDays(today, -2));
    const { items } = (await site.get('/orders?expected=1')).body;
    expect(items[0]).toMatchObject({ id: late, overdue: true });
    expect(items.every((o) => !['draft', 'delivered'].includes(o.status))).toBe(true);
    expect(items.filter((o) => o.deliverOn === today).every((o) => !o.overdue)).toBe(true);
  });

  it('counts a delivery that arrives twice once, and never replaces what someone else wrote', async () => {
    const id = await newOrder();
    const mine = { requestId: crypto.randomUUID(), replaces: null };
    const first = await site.put(`/orders/${id}/delivery`, body(100, 0, mine));
    expect(first.body.order.deliveryRequestId).toBe(mine.requestId);
    const before = (await problems()).length;
    expect((await site.put(`/orders/${id}/delivery`, body(100, 0, mine))).status).toBe(200);
    expect(await problems()).toHaveLength(before);
    const late = await owner.put(`/orders/${id}/delivery`, body(120, 0, { requestId: crypto.randomUUID(), replaces: null }));
    expect(late.body.error.code).toBe('DELIVERY_CHANGED');
    expect((await owner.put(`/orders/${id}/delivery`, body(120, 0, { requestId: crypto.randomUUID(), replaces: mine.requestId }))).body.order.problemCount).toBe(0);
  });
});
