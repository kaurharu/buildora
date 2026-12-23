// Asset register (G1): private to each business, numbered, searchable, archived instead of deleted
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const URL = '/api/v1/assets';
const as = ({ token }) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
  };
};
const digger = {
  name: 'Mini excavator', category: 'machine', makeModel: 'Kubota U17', serialNumber: 'KB1234',
  purchasedOn: '2025-03-01', purchasePrice: '$32,000', keptAt: 'Yard', notes: '',
};

let tenantId;
let owner;
beforeAll(async () => {
  tenantId = await createTenant();
  owner = as(await signedIn(app, request, { tenantId }));
});
afterAll(async () => {
  await pool.end();
});

describe('Assets (G1)', () => {
  it('adds an asset with the next number and writes the activity log', async () => {
    const res = await owner.post(URL, digger);
    expect(res.status).toBe(201);
    expect(res.body.asset).toMatchObject({ number: 'A-001', name: 'Mini excavator', purchasePrice: '32000.00', purchasedOn: '2025-03-01', notes: null, status: 'active' });
    expect((await owner.post(URL, { name: 'Work ute', category: 'vehicle' })).body.asset.number).toBe('A-002');
    const log = await owner.get('/api/v1/audit?type=asset');
    expect(log.body.items.map((i) => i.summary)).toEqual(['Added asset A-002 Work ute', 'Added asset A-001 Mini excavator']);
  });

  it('gives different numbers to assets added at the same moment', async () => {
    const other = as(await signedIn(app, request));
    const all = await Promise.all([1, 2, 3, 4, 5].map((n) => other.post(URL, { name: `Drill ${n}`, category: 'power_tool' })));
    expect(all.map((r) => r.body.asset.number).sort()).toEqual(['A-001', 'A-002', 'A-003', 'A-004', 'A-005']);
  });

  it('shows a message on each wrong field', async () => {
    const res = await owner.post(URL, { name: ' ', category: 'boat', purchasedOn: '2999-01-01', purchasePrice: 'a lot' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['category', 'name', 'purchasePrice', 'purchasedOn']);
  });

  it('refuses the same serial number twice in one business, and leaves no gap in the numbers', async () => {
    const res = await owner.post(URL, { ...digger, name: 'Second excavator', serialNumber: 'kb1234' });
    expect(res.status).toBe(409);
    expect(res.body.error.fields.serialNumber).toMatch(/already have an asset/);
    expect((await owner.post(URL, { name: 'Extension ladder', category: 'access' })).body.asset.number).toBe('A-003');
  });

  it('finds an asset by number, name, serial or type', async () => {
    const names = async (params) => (await owner.get(`${URL}?${params}`)).body.items.map((a) => a.name);
    expect(await names('')).toEqual(['Mini excavator', 'Work ute', 'Extension ladder']);
    expect(await names('q=a-002')).toEqual(['Work ute']);
    expect(await names('q=kb12')).toEqual(['Mini excavator']);
    expect(await names('category=access')).toEqual(['Extension ladder']);
    expect(await names('q=%25')).toEqual([]);
  });

  it('changes, archives and restores an asset', async () => {
    const [ute] = (await owner.get(`${URL}?q=ute`)).body.items;
    const changed = await owner.put(`${URL}/${ute.id}`, { ...ute, keptAt: 'Office garage' });
    expect(changed.body.asset).toMatchObject({ number: 'A-002', keptAt: 'Office garage' });
    expect((await owner.post(`${URL}/${ute.id}/archive`)).body.asset.status).toBe('archived');
    expect((await owner.get(`${URL}?q=ute`)).body.items).toEqual([]);
    expect((await owner.get(`${URL}?q=ute&status=archived`)).body.items).toHaveLength(1);
    expect((await owner.post(`${URL}/${ute.id}/restore`)).body.asset.status).toBe('active');
  });

  it('is closed to other businesses and to people on site', async () => {
    const [asset] = (await owner.get(URL)).body.items;
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`${URL}/${asset.id}`)).status).toBe(404);
    expect((await stranger.put(`${URL}/${asset.id}`, digger)).status).toBe(404);
    expect((await as(await signedIn(app, request, { tenantId, role: 'office_admin' })).get(URL)).status).toBe(200);
    for (const role of ['supervisor', 'employee', 'client']) {
      expect((await as(await signedIn(app, request, { tenantId, role })).get(URL)).status).toBe(403);
    }
  });
});
