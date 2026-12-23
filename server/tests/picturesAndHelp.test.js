// Profile pictures, the Help manual and address suggestions
import { describe, it, expect, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, createUser, PASSWORD, signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});
afterEach(() => vi.unstubAllGlobals());

const as = ({ token, userId }) => {
  const call = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { userId, get: call('get'), post: call('post'), delete: call('delete') };
};
const arrive = (url, type) => simulateBrowserUpload(url.replace('memory://upload/', ''), Buffer.from('file'), type);

describe('Profile picture', () => {
  const upload = async (me, type = 'image/png') => {
    const { fileId, upload: { url } } = (await me.post('/me/avatar', { fileName: 'me.png', mimeType: 'image/png', sizeBytes: 900 })).body;
    await arrive(url, type);
    return me.post(`/me/avatar/${fileId}/confirm`);
  };

  it('is there for every role and leaves the logo of the business alone', async () => {
    const tenantId = await createTenant();
    for (const role of ['owner', 'employee', 'client']) {
      const me = as(await signedIn(app, request, { tenantId, role }));
      expect((await me.get('/me/avatar')).body).toEqual({ avatarId: null, url: null });
      const first = await upload(me);
      expect(first.status, role).toBe(200);
      expect(first.body.url).toContain(`avatars/${me.userId}/`);
      const second = (await upload(me)).body;
      expect(second.avatarId).not.toBe(first.body.avatarId);
      const { user } = (await me.get('/auth/me')).body;
      expect(user.avatarId).toBe(second.avatarId);
      expect(user.tenant.logoId ?? null).toBe(null);
      expect((await me.delete('/me/avatar')).body).toEqual({ avatarId: null, url: null });
    }
  });

  it('refuses other files, and a picture somebody else sent', async () => {
    const tenantId = await createTenant();
    const [a, b] = [as(await signedIn(app, request, { tenantId })), as(await signedIn(app, request, { tenantId, role: 'employee' }))];
    expect((await a.post('/me/avatar', { fileName: 'me.gif', mimeType: 'image/gif', sizeBytes: 900 })).status).toBe(400);
    expect((await upload(a, 'text/html')).status).toBe(400);
    const { fileId, upload: { url } } = (await a.post('/me/avatar', { fileName: 'me.png', mimeType: 'image/png', sizeBytes: 900 })).body;
    await arrive(url, 'image/png');
    expect((await b.post(`/me/avatar/${fileId}/confirm`)).body.error.code).toBe('UPLOAD_MISSING');
  });
});

describe('Help manual', () => {
  it('is uploaded by the Platform Admin and read by everybody', async () => {
    const { email, userId } = await createUser();
    await query('UPDATE users SET is_platform_admin = true WHERE id = $1', [userId]);
    const admin = as((await request(app).post('/api/v1/auth/admin/login').send({ email, password: PASSWORD })).body);
    const tenantId = await createTenant();
    const people = [];
    for (const role of ['owner', 'office_admin', 'supervisor', 'employee', 'client']) people.push(as(await signedIn(app, request, { tenantId, role, areas: [] })));
    await admin.delete('/help/manual');
    expect((await people[0].get('/help/manual')).body).toEqual({ manual: null });
    const file = { fileName: 'Buildora manual.pdf', mimeType: 'application/pdf', sizeBytes: 5000 };
    for (const p of people) expect((await p.post('/help/manual', file)).status).toBe(403);
    expect((await admin.post('/help/manual', { ...file, fileName: 'manual.docx' })).status).toBe(400);

    const { fileId, upload } = (await admin.post('/help/manual', file)).body;
    expect((await admin.post(`/help/manual/${fileId}/confirm`, { fileName: file.fileName })).body.error.code).toBe('UPLOAD_MISSING');
    await arrive(upload.url, 'application/pdf');
    expect((await admin.post(`/help/manual/${fileId}/confirm`, { fileName: file.fileName })).status).toBe(200);
    for (const p of people) expect((await p.get('/help/manual')).body.manual).toMatchObject({ fileName: file.fileName, url: expect.stringContaining('help/') });
    expect((await request(app).get('/api/v1/help/manual')).status).toBe(401);
    expect((await admin.delete('/help/manual')).body).toEqual({ manual: null });
    await query('UPDATE users SET is_platform_admin = false WHERE id = $1', [userId]);
  });
});

describe('Address suggestions', () => {
  const place = (properties, coordinates = [152.76, -27.61]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates }, properties: { countrycode: 'AU', ...properties } });
  const answer = (features, ok = true) => {
    const fetch = vi.fn(async () => ({ ok, status: ok ? 200 : 500, json: async () => ({ features }) }));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('gives the parts of each address and keeps the number the person typed', async () => {
    const me = as(await signedIn(app, request, { role: 'employee' }));
    const street = { type: 'street', name: 'Wattle Street', district: 'Raceview', city: 'Ipswich', state: 'Queensland', postcode: '4305' };
    const fetch = answer([
      place({ type: 'house', housenumber: '12', street: 'Wattle Street', city: 'Ipswich', state: 'Queensland', postcode: '4305' }),
      place(street), place(street), place({ ...street, countrycode: 'NZ' }), place({ type: 'city', name: 'Wattle' }),
    ]);
    const { items } = (await me.get(`/addresses?q=${encodeURIComponent('3/12  Wattle St')}`)).body;
    expect(items.map((i) => i.label)).toEqual(['3/12 Wattle Street, Ipswich QLD 4305', '3/12 Wattle Street, Raceview QLD 4305']);
    expect(items[0]).toMatchObject({ street: '3/12 Wattle Street', suburb: 'Ipswich', state: 'QLD', postcode: '4305', latitude: -27.61, longitude: 152.76, exact: true });
    expect(items[1].exact).toBe(false);
    // Nothing about the person or the business leaves
    const [url, options] = fetch.mock.calls[0];
    expect(url.searchParams.get('q')).toBe('3/12 Wattle St');
    expect(JSON.stringify([String(url), options.headers]).toLowerCase()).not.toContain('buildora');

    await me.get(`/addresses?q=${encodeURIComponent('3/12 wattle st')}`);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('waits for four letters, and says so when the service is down', async () => {
    const me = as(await signedIn(app, request));
    const fetch = answer([], false);
    expect((await me.get('/addresses?q=12')).body).toEqual({ items: [] });
    expect(fetch).not.toHaveBeenCalled();
    const down = await me.get('/addresses?q=nowhere+street');
    expect([down.status, down.body.error.code]).toEqual([503, 'ADDRESS_SEARCH_DOWN']);
    expect((await request(app).get('/api/v1/addresses?q=nowhere+street')).status).toBe(401);
  });
});
