// Tax rates kept as settings (K2): planned ahead, never changed once in use
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { TEST_ADMIN } from './globalSetup.js';
import { createTenant, signedIn } from './helpers.js';

const as = (token) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), delete: send('delete') };
};
// Far in the future, so the other tests keep today's rates
const clean = () => query(`DELETE FROM tax_settings WHERE effective_from >= '2090-01-01'`);
let admin;
beforeAll(async () => {
  await clean();
  admin = as((await request(app).post('/api/v1/auth/admin/login').send(TEST_ADMIN)).body.token);
});
afterAll(async () => { await clean(); await pool.end(); });
const setting = (res, key) => res.body.items.find((i) => i.key === key);

describe('Tax settings (K2)', () => {
  it('starts with the ATO’s values, and picks the one of the day', async () => {
    const res = await admin.get('/admin/tax-settings');
    expect(res.body.items.map((i) => [i.key, i.current.value])).toEqual([['gst_rate', 10], ['super_rate', 12], ['no_abn_rate', 47], ['no_abn_threshold', 75]]);
    const { rows } = await query(`SELECT tax_setting('super_rate', '2025-06-30')::float8 AS before, tax_setting('super_rate', '2025-07-01')::float8 AS after`);
    expect(rows[0]).toEqual({ before: 11.5, after: 12 });
  });

  it('plans a change, refuses the same day twice, and can remove it before it starts', async () => {
    const change = { key: 'super_rate', value: '12.5', effectiveFrom: '2090-07-01' };
    const planned = await admin.post('/admin/tax-settings', change);
    expect(planned.status).toBe(201);
    const [next] = setting(planned, 'super_rate').upcoming;
    expect(next).toMatchObject({ value: 12.5, effectiveFrom: '2090-07-01' });
    expect((await admin.post('/admin/tax-settings', change)).status).toBe(409);
    expect(setting(await admin.delete(`/admin/tax-settings/${next.id}`), 'super_rate').upcoming).toEqual([]);
  });

  it('refuses to change what is already in use, and values that make no sense', async () => {
    const post = async (body) => (await admin.post('/admin/tax-settings', { key: 'gst_rate', value: '15', effectiveFrom: '2090-01-01', ...body })).body.error.fields;
    expect(await post({ effectiveFrom: todayLocal() })).toHaveProperty('effectiveFrom');
    expect(await post({ value: '100' })).toHaveProperty('value');
    expect(await post({ value: '-1' })).toHaveProperty('value');
    expect(await post({ key: 'other' })).toHaveProperty('key');
    const { current } = setting(await admin.get('/admin/tax-settings'), 'gst_rate');
    expect((await admin.delete(`/admin/tax-settings/${current.id}`)).body.error.code).toBe('ALREADY_IN_USE');
  });

  it('is for the Platform Admin only', async () => {
    const owner = await signedIn(app, request, { tenantId: await createTenant() });
    expect((await as(owner.token).get('/admin/tax-settings')).status).toBe(403);
  });

  it('works out each order with the rate of the day it was sent', async () => {
    const tenantId = await createTenant();
    const owner = as((await signedIn(app, request, { tenantId })).token);
    const projectId = (await owner.post('/projects', { name: '12 Wattle St', startDate: '2027-02-01', targetEndDate: '2027-08-30' })).body.project.id;
    const supplierId = (await owner.post('/suppliers', { businessName: 'Coast Timber', email: 'orders@example.com' })).body.supplier.id;
    const categoryId = (await owner.post('/material-categories', { name: 'Timber' })).body.items[0].id;
    const itemTypeId = (await owner.post('/item-types', { name: 'Framing', unit: 'each' })).body.items[0].id;
    const material = async (name, priceIncludesGst) => (await owner.post('/materials', { name, categoryId, itemTypeId, unitPrice: priceIncludesGst ? '115' : '100', priceIncludesGst, supplierId })).body.material.id;
    const items = [{ materialId: await material('Without GST', false), quantity: '1' }, { materialId: await material('With GST', true), quantity: '1' }];
    const res = await owner.post('/orders', { supplierId, projectId, deliverOn: addDays(todayLocal(), 7), timeOfDay: 'any', notes: '', items });
    expect(res.body.order).toMatchObject({ gstRate: 10, subtotal: '204.55', gst: '20.45' });
    await admin.post('/admin/tax-settings', { key: 'gst_rate', value: '15', effectiveFrom: '2090-01-01' });
    await query(`UPDATE orders SET status = 'sent', sent_at = '2090-02-01' WHERE id = $1`, [res.body.order.id]);
    expect((await owner.get(`/orders/${res.body.order.id}`)).body.order).toMatchObject({ gstRate: 15, subtotal: '200.00', gst: '30.00' });
    expect((await owner.get('/orders/defaults')).body).toEqual({ gstRate: 10 });
  });
});
