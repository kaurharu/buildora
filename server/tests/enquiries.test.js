// Enquiries between contractors (5.16)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return { get: (url) => auth(request(app).get(`/api/v1${url}`)), post: (url, body) => auth(request(app).post(`/api/v1${url}`)).send(body) };
};
async function business(name) {
  const tenantId = await createTenant({ businessName: name });
  return { id: tenantId, api: as((await signedIn(app, request, { tenantId })).token) };
}
const ask = (from, to, extra) => from.api.post('/enquiries', { contractorId: to.id, subject: 'Painting inside', message: 'Do you have time in March?', place: 'Bardon QLD', ...extra });

let builder;
let painter;
beforeAll(async () => {
  [builder, painter] = [await business('Coast Builders'), await business('Bright Painting')];
});
afterAll(() => pool.end());

describe('Enquiries', () => {
  it('starts a conversation that both sides read, without private details', async () => {
    const sent = await ask(builder, painter);
    expect(sent.status).toBe(201);
    const { id } = sent.body.enquiry;
    const [row] = (await painter.api.get('/enquiries')).body.items;
    expect(row).toMatchObject({ id, otherName: 'Coast Builders', unread: 1, sent: false });
    expect((await painter.api.get('/notifications')).body.items[0]).toMatchObject({ kind: 'enquiry', link: `/enquiries/${id}`, title: 'Enquiry from Coast Builders: Painting inside' });

    const opened = await painter.api.get(`/enquiries/${id}`);
    expect(opened.body.messages).toMatchObject([{ mine: false, authorName: null, body: 'Do you have time in March?' }]);
    expect(JSON.stringify(opened.body)).not.toContain('@buildora.test');
    expect((await painter.api.get('/enquiries')).body.items[0].unread).toBe(0);

    await painter.api.post(`/enquiries/${id}/messages`, { body: 'Yes, from the 8th.' });
    expect((await builder.api.get('/enquiries?box=sent')).body.items[0]).toMatchObject({ unread: 1, lastBody: 'Yes, from the 8th.' });
    expect((await ask(builder, painter)).body.error.code).toBe('ENQUIRY_OPEN');

    const stranger = await business('Someone Else');
    expect((await stranger.api.get(`/enquiries/${id}`)).status).toBe(404);
    expect((await stranger.api.post(`/enquiries/${id}/messages`, { body: 'Hi' })).status).toBe(404);
    expect((await stranger.api.post(`/enquiries/${id}/close`)).status).toBe(404);
  });

  it('stops when one side closes it, and gives the closed side a pause', async () => {
    const [{ id }] = (await painter.api.get('/enquiries')).body.items;
    expect((await painter.api.post(`/enquiries/${id}/close`)).body.enquiry).toMatchObject({ closed: true, closedByUs: true });
    expect((await builder.api.post(`/enquiries/${id}/messages`, { body: 'Hello?' })).body.error.code).toBe('ENQUIRY_CLOSED');
    expect((await ask(builder, painter)).body.error.code).toBe('ENQUIRY_PAUSED');
    await query(`UPDATE enquiries SET closed_at = now() - interval '31 days' WHERE id = $1`, [id]);
    const again = await ask(builder, painter);
    expect(again.status).toBe(201);
    await builder.api.post(`/enquiries/${again.body.enquiry.id}/close`); // closing your own is no reason to wait
    expect((await ask(builder, painter)).status).toBe(201);
  });

  it('allows 10 new enquiries in 24 hours, also when they arrive together', async () => {
    const busy = await business('Busy Builders');
    const others = await Promise.all(Array.from({ length: 12 }, (_, i) => createTenant({ businessName: `Trade ${i}` })));
    const results = await Promise.all(others.map((id) => ask(busy, { id })));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 429)).toHaveLength(2);
  });

  it('checks the form, and reaches only active businesses other than your own', async () => {
    const bad = await ask(builder, painter, { subject: '', message: ' ', neededFrom: '2020-01-01' });
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(['message', 'neededFrom', 'subject']);
    expect((await ask(builder, builder)).status).toBe(404);
    const closed = await createTenant({ status: 'suspended' });
    expect((await ask(builder, { id: closed })).status).toBe(404);
    expect((await builder.api.get(`/contractors/${closed}`)).status).toBe(404);
    expect((await builder.api.get(`/contractors/${painter.id}`)).body.contractor).toMatchObject({ businessName: 'Bright Painting' });
    const supervisor = as((await signedIn(app, request, { tenantId: builder.id, role: 'supervisor' })).token);
    expect((await supervisor.get('/enquiries')).status).toBe(403);
  });
});
