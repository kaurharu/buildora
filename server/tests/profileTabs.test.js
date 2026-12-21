// My profile tabs (CR-03): Business, Licences and credentials, Emergency contacts
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { isValidAbn, isValidAcn } from '../src/lib/abn.js';
import { expiryStatus } from '../src/modules/profile/profile.service.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
    put: (url, body) => auth(request(app).put(url)).send(body),
    del: (url) => auth(request(app).delete(url)),
  };
};

// Real-format numbers that pass the check digits
const ABN = '51824753556';
const ACN = '000000019';

describe('ABN and ACN check digits', () => {
  it('accepts valid numbers and catches a typo', () => {
    expect(isValidAbn(ABN)).toBe(true);
    expect(isValidAbn('51 824 753 556')).toBe(true);
    expect(isValidAbn('51824753557')).toBe(false);
    expect(isValidAcn(ACN)).toBe(true);
    expect(isValidAcn('000000018')).toBe(false);
  });
});

describe('Business tab (FR-USR-09)', () => {
  it('lets the owner edit the business, checking the ABN', async () => {
    const owner = await signedIn(app, request, {});
    const api = as(owner.token);
    const bad = await api.put('/api/v1/me/business', { businessName: 'Ridge Builders', abn: '51824753557' });
    expect(bad.body.error.fields.abn).toMatch(/not valid/);
    const noAbn = await api.put('/api/v1/me/business', { businessName: 'Ridge Builders', gstRegistered: true });
    expect(noAbn.body.error.fields.abn).toMatch(/GST needs an ABN/);

    const ok = await api.put('/api/v1/me/business', { businessName: 'Ridge Builders', abn: '51 824 753 556', acn: ACN, businessAddress: '1 Main St, Ipswich QLD', gstRegistered: true });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ appliesTo: 'business', business: { businessName: 'Ridge Builders', abn: ABN, acn: ACN, gstRegistered: true } });
  });

  it('keeps an ABN worker\'s details on their own membership, and refuses TFN workers', async () => {
    const tenantId = await createTenant();
    const abnWorker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
    const res = await as(abnWorker.token).put('/api/v1/me/business', { businessName: 'Jo Singh Carpentry', abn: ABN });
    expect(res.body).toMatchObject({ appliesTo: 'me', business: { businessName: 'Jo Singh Carpentry' } });
    const tfnWorker = await signedIn(app, request, { tenantId, role: 'employee' });
    expect((await as(tfnWorker.token).get('/api/v1/me/business')).status).toBe(403);
  });
});

describe('Licences and credentials (FR-USR-10)', () => {
  it('works out the expiry status', () => {
    expect(expiryStatus(null, '2027-01-10')).toBe('no_expiry');
    expect(expiryStatus('2027-01-09', '2027-01-10')).toBe('expired');
    expect(expiryStatus('2027-02-09', '2027-01-10')).toBe('expiring');
    expect(expiryStatus('2027-02-10', '2027-01-10')).toBe('valid');
  });

  it('adds a licence with a file, and keeps it private to the person', async () => {
    const tenantId = await createTenant();
    const worker = await signedIn(app, request, { tenantId, role: 'employee' });
    const api = as(worker.token);
    const added = await api.post('/api/v1/me/licences', { type: 'White Card', number: 'WC123', expiresOn: '' });
    expect(added.status).toBe(201);
    expect(added.body.licence).toMatchObject({ type: 'White Card', status: 'no_expiry', file: null, forBusiness: false });

    const id = added.body.licence.id;
    const start = await api.post(`/api/v1/me/licences/${id}/file`, { fileName: 'white-card.jpg', mimeType: 'image/jpeg', sizeBytes: 50 });
    await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(50), 'image/jpeg');
    const done = await api.post(`/api/v1/me/licences/${id}/file/${start.body.fileId}/confirm`);
    expect(done.body.licence.file).toMatchObject({ name: 'white-card.jpg' });

    const someoneElse = await signedIn(app, request, { tenantId, role: 'employee' });
    expect((await as(someoneElse.token).del(`/api/v1/me/licences/${id}`)).status).toBe(404);
    expect((await api.get('/api/v1/me/licences')).body.items).toHaveLength(1);
    expect((await api.del(`/api/v1/me/licences/${id}`)).status).toBe(204);
  });
});

describe('Emergency contacts (FR-USR-11)', () => {
  it('lets a worker keep contacts that the employer can see', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const worker = await signedIn(app, request, { tenantId, role: 'employee' });
    const api = as(worker.token);
    expect((await api.post('/api/v1/me/emergency-contacts', { name: 'Priya Singh', relationship: 'Partner', phone: 'abc' })).status).toBe(400);
    const added = await api.post('/api/v1/me/emergency-contacts', { name: 'Priya Singh', relationship: 'Partner', phone: '0400 111 222' });
    expect(added.body.items).toHaveLength(1);

    const seen = await as(owner.token).get(`/api/v1/users/${worker.userId}/emergency-contacts`);
    expect(seen.body.items[0]).toMatchObject({ name: 'Priya Singh', phone: '0400 111 222' });
    const outsider = await signedIn(app, request, {});
    expect((await as(outsider.token).get(`/api/v1/users/${worker.userId}/emergency-contacts`)).status).toBe(404);
  });
});
