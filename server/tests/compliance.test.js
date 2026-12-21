// Compliance tracker (1.18): staff licences and business insurance, expired and expiring first
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { todayLocal, addDays } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

afterAll(async () => {
  await pool.end();
});

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(url)),
    post: (url, body) => auth(request(app).post(url)).send(body),
  };
};

describe('Compliance tracker (1.18)', () => {
  it('lists every staff credential with its status, worst first, and counts them', async () => {
    const today = todayLocal();
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const worker = await signedIn(app, request, { tenantId, role: 'employee' });
    await as(owner.token).post('/api/v1/me/licences', { type: 'Public liability insurance', expiresOn: addDays(today, 10), forBusiness: true });
    await as(worker.token).post('/api/v1/me/licences', { type: 'White Card' });
    await as(worker.token).post('/api/v1/me/licences', { type: 'First aid certificate', expiresOn: addDays(today, -3) });
    await as(worker.token).post('/api/v1/me/licences', { type: 'Working at heights', expiresOn: addDays(today, 200) });

    const res = await as(owner.token).get('/api/v1/compliance');
    expect(res.status).toBe(200);
    expect(res.body.items.map((i) => [i.type, i.status])).toEqual([
      ['First aid certificate', 'expired'],
      ['Public liability insurance', 'expiring'],
      ['Working at heights', 'valid'],
      ['White Card', 'no_expiry'],
    ]);
    expect(res.body.counts).toEqual({ expired: 1, expiring: 1, valid: 1, no_expiry: 1 });
    expect(res.body.items[1]).toMatchObject({ daysLeft: 10, forBusiness: true, person: { fullName: 'Test owner' } });
    expect((await as(owner.token).get('/api/v1/compliance?status=expired')).body.items).toHaveLength(1);
  });

  it('keeps other businesses out and is not open to workers', async () => {
    const tenantId = await createTenant();
    const owner = await signedIn(app, request, { tenantId });
    const outsiderWorker = await signedIn(app, request, { role: 'employee' });
    await as(outsiderWorker.token).post('/api/v1/me/licences', { type: 'White Card' });
    expect((await as(owner.token).get('/api/v1/compliance')).body.items).toHaveLength(0);
    const worker = await signedIn(app, request, { tenantId, role: 'employee' });
    expect((await as(worker.token).get('/api/v1/compliance')).status).toBe(403);
  });
});
