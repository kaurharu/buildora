// Material library (E3, CR-08): own category tree, item types with units, and priced materials
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn, openOrders } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    put: (url, body) => auth(request(app).put(V1 + url)).send(body),
  };
};
const find = (res, name) => res.body.items.find((i) => i.name === name);

let tenantId;
let api;
let timber;
let framing;
let hardware;
let length;
let box;
let supplier;
beforeAll(async () => {
  tenantId = await createTenant();
  api = as((await signedIn(app, request, { tenantId })).token);
  timber = find(await api.post('/material-categories', { name: 'Timber' }), 'Timber');
  framing = find(await api.post('/material-categories', { name: 'Framing', parentId: timber.id }), 'Framing');
  hardware = find(await api.post('/material-categories', { name: 'Hardware' }), 'Hardware');
  length = find(await api.post('/item-types', { name: 'Timber length', unit: 'm' }), 'Timber length');
  box = find(await api.post('/item-types', { name: 'Box of screws', unit: 'box' }), 'Box of screws');
  supplier = (await api.post('/suppliers', { businessName: 'Coastal Timber', email: 'orders@coastal.example' })).body.supplier;
});
afterAll(async () => {
  await pool.end();
});

const pine = (extra) => ({ name: '90x45 MGP10 pine', categoryId: framing.id, itemTypeId: length.id, supplierId: supplier.id, unitPrice: '7.80', ...extra });

describe('Material categories and item types', () => {
  it('returns the category tree with each full path, children under their parent', async () => {
    const { items } = (await api.get('/material-categories')).body;
    expect(items.map((c) => [c.path, c.depth])).toEqual([['Hardware', 0], ['Timber', 0], ['Timber › Framing', 1]]);
  });

  it('refuses a duplicate name at the same level but allows it under another parent', async () => {
    expect((await api.post('/material-categories', { name: 'TIMBER' })).status).toBe(409);
    expect((await api.post('/material-categories', { name: 'Framing', parentId: timber.id })).status).toBe(409);
    expect((await api.post('/material-categories', { name: 'Framing', parentId: hardware.id })).status).toBe(201);
  });

  it('keeps every list private to the business', async () => {
    const other = as((await signedIn(app, request)).token);
    expect((await other.get('/material-categories')).body.items).toEqual([]);
    expect((await other.get('/item-types')).body.items).toEqual([]);
    expect((await other.post('/material-categories', { name: 'Sneaky', parentId: timber.id })).status).toBe(404);
    expect((await other.put(`/item-types/${length.id}`, { name: 'Mine', unit: 'm' })).status).toBe(404);
    const res = await other.post('/materials', pine());
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['categoryId', 'itemTypeId', 'supplierId']);
  });
});

describe('Materials (E3)', () => {
  let material;

  it('adds a material and keeps the price exact to the cent', async () => {
    const res = await api.post('/materials', pine());
    expect(res.status).toBe(201);
    material = res.body.material;
    expect(material).toMatchObject({ unitPrice: '7.80', unit: 'm', categoryName: 'Framing', supplierName: 'Coastal Timber', priceIncludesGst: false });
    const typed = await api.post('/materials', pine({ name: 'Steel beam', unitPrice: '$1,250.5', categoryId: hardware.id, supplierId: '' }));
    expect(typed.body.material).toMatchObject({ unitPrice: '1250.50', supplierId: null });
  });

  it('refuses a bad price, a missing category and a duplicate name', async () => {
    const res = await api.post('/materials', { name: 'X1', itemTypeId: length.id, unitPrice: '7.805' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['categoryId', 'unitPrice']);
    expect((await api.post('/materials', pine({ name: '90X45 mgp10 PINE' }))).status).toBe(409);
  });

  it('searches, and a parent category also finds what is in its sub-categories', async () => {
    const names = async (query) => (await api.get(`/materials?${query}`)).body.items.map((m) => m.name);
    expect(await names(`categoryId=${timber.id}`)).toEqual(['90x45 MGP10 pine']);
    expect(await names(`categoryId=${hardware.id}`)).toEqual(['Steel beam']);
    expect(await names('q=coastal')).toEqual(['90x45 MGP10 pine']);
    expect(await names(`supplierId=${supplier.id}`)).toEqual(['90x45 MGP10 pine']);
  });

  it('protects a category, item type or unit that is in use', async () => {
    expect((await api.post(`/material-categories/${timber.id}/archive`)).status).toBe(422);
    expect((await api.post(`/material-categories/${framing.id}/archive`)).status).toBe(422);
    expect((await api.post(`/item-types/${length.id}/archive`)).status).toBe(422);
    expect((await api.put(`/item-types/${length.id}`, { name: 'Timber length', unit: 'each' })).status).toBe(422);
    expect((await api.put(`/item-types/${length.id}`, { name: 'Timber by the metre', unit: 'm' })).status).toBe(200);
    expect((await api.post(`/item-types/${box.id}/archive`)).status).toBe(200);
  });

  it('can still be edited after its supplier is archived, but a new one cannot choose that supplier', async () => {
    await api.post(`/suppliers/${supplier.id}/archive`);
    const res = await api.put(`/materials/${material.id}`, pine({ unitPrice: '8.10' }));
    expect(res.body.material).toMatchObject({ unitPrice: '8.10', supplierName: 'Coastal Timber' });
    expect((await api.post('/materials', pine({ name: 'Other pine' }))).body.error.fields).toHaveProperty('supplierId');
    const log = (await api.get('/audit?type=material&q=changed')).body.items;
    expect(log[0]).toMatchObject({ before: { unitPrice: '7.80' }, after: { unitPrice: '8.10' } });
  });

  it('archives and restores, asking for an archived category to be restored first', async () => {
    expect((await api.post(`/materials/${material.id}/archive`)).body.material.status).toBe('archived');
    expect((await api.get('/materials?status=archived')).body.items).toHaveLength(1);
    expect((await api.post(`/material-categories/${framing.id}/archive`)).status).toBe(200);
    expect((await api.post(`/materials/${material.id}/restore`)).status).toBe(422);
    await api.post(`/material-categories/${framing.id}/restore`);
    expect((await api.post(`/materials/${material.id}/restore`)).body.material.status).toBe('active');
  });

  it('lets a supervisor only look, and keeps workers out', async () => {
    const login = async (role) => as((await signedIn(app, request, { tenantId, role })).token);
    const person = await signedIn(app, request, { tenantId, role: 'supervisor' });
    await openOrders(tenantId, person.userId);
    const supervisor = as(person.token);
    expect((await supervisor.get('/materials')).status).toBe(200);
    expect((await supervisor.post('/materials', pine({ name: 'Nope' }))).status).toBe(403);
    expect((await supervisor.post('/item-types', { name: 'Nope', unit: 'm' })).status).toBe(403);
    expect((await (await login('employee')).get('/materials')).status).toBe(403);
  });
});
