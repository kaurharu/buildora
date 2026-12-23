// One calendar for everything (K6): each part comes from its own table
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
let owner; let projectId;
const add = async (sql, params) => (await query(`${sql} RETURNING id`, params)).rows[0].id;
beforeAll(async () => {
  owner = as(await signedIn(app, request, { tenantId: await createTenant({ businessName: 'Harbour Build Co' }) }));
  projectId = (await owner.post('/projects', { name: 'Lot 12', startDate: '2029-03-01', targetEndDate: '2029-08-31' })).body.project.id;
});
afterAll(async () => { await pool.end(); });
const month = async (value, who = owner) => (await who.get(`/calendar?month=${value}`)).body;

describe('Calendar (K6)', () => {
  it('shows every kind of entry of a month, with a link to the real thing', async () => {
    const { tenantId: t, userId: u } = owner;
    const supplier = await add(`INSERT INTO suppliers (tenant_id, business_name, email) VALUES ($1, 'Coastal Timber', 'orders@coastal.example')`, [t]);
    const order = (n, status, day) => add(`INSERT INTO orders (tenant_id, order_number, supplier_id, project_id, deliver_on, time_of_day, status) VALUES ($1, $2, $3, $4, $5, 'morning', $6)`, [t, n, supplier, projectId, day, status]);
    const sent = await order(901, 'sent', '2029-03-06');
    await order(902, 'draft', '2029-03-06');
    const sub = await createTenant({ businessName: 'Bright Painting' });
    await query('INSERT INTO tenant_subcontractors (main_tenant_id, sub_tenant_id) VALUES ($1, $2)', [t, sub]);
    await add(`INSERT INTO work_packages (tenant_id, project_id, trade_category_id, sub_tenant_id, scope, agreed_price, status, starts_on, ends_on, sent_by, sent_at, accepted_by, accepted_at)
               SELECT $1, $2, id, $3, 'Walls', 100, 'accepted', '2029-02-20', '2029-04-20', $4, now(), $4, now() FROM trade_categories WHERE name = 'Painter'`, [t, projectId, sub, u]);
    const asset = (await owner.post('/assets', { name: 'Mini excavator', category: 'machine' })).body.asset.id;
    await add(`INSERT INTO asset_bookings (tenant_id, asset_id, project_id, first_day, last_day, created_by) VALUES ($1, $2, $3, '2029-03-12', '2029-03-14', $4)`, [t, asset, projectId, u]);
    await add(`INSERT INTO asset_checks (tenant_id, asset_id, kind, title, due_on, created_by) VALUES ($1, $2, 'paper', 'Rego', '2029-03-20', $3)`, [t, asset, u]);
    await add(`INSERT INTO hires (tenant_id, project_id, supplier_id, machine, first_day, last_day, status, day_rate, delivery_fee, created_by) VALUES ($1, $2, $3, 'Scissor lift', '2029-03-15', '2029-03-16', 'booked', 1, 1, $4)`, [t, projectId, supplier, u]);
    await add(`INSERT INTO leave_requests (tenant_id, user_id, type, first_day, last_day, status) VALUES ($1, $2, 'unpaid', '2029-03-19', '2029-03-21', 'approved')`, [t, u]);
    await add(`INSERT INTO pay_runs (tenant_id, run_number, first_day, weeks, pay_on, created_by) VALUES ($1, 1, '2029-03-05', 1, '2029-03-14', $2)`, [t, u]);
    await add(`INSERT INTO defects (tenant_id, project_id, title, due_on, created_by) VALUES ($1, $2, 'Crack', '2029-03-22', $3)`, [t, projectId, u]);

    const data = await month('2029-03');
    expect(data).toMatchObject({ month: '2029-03', from: '2029-02-26', to: '2029-04-01' });
    expect(data.items.map((i) => [i.kind, i.firstDay, i.title])).toEqual([
      ['subcontractor', '2029-02-20', 'Bright Painting: Painter'],
      ['site', '2029-03-01', 'Lot 12 starts'],
      ['delivery', '2029-03-06', 'Delivery from Coastal Timber'],
      ['equipment', '2029-03-12', 'Mini excavator'],
      ['money', '2029-03-14', 'Payday'],
      ['equipment', '2029-03-15', 'Hired: Scissor lift'],
      ['people', '2029-03-19', 'Test owner is on leave'],
      ['equipment', '2029-03-20', 'Rego ends'],
      ['site', '2029-03-22', 'Defect due: Crack'],
    ]);
    expect(data.items[2]).toMatchObject({ detail: 'Lot 12, morning', link: `/orders/${sent}` });
    // Long work is in the next month too, and a moved delivery is right at once
    expect((await month('2029-04')).items.map((i) => i.title)).toEqual(['Bright Painting: Painter']);
    await query(`UPDATE orders SET deliver_on = '2029-05-02' WHERE id = $1`, [sent]);
    expect((await month('2029-05')).items.map((i) => i.title)).toEqual(['Delivery from Coastal Timber']);
  });

  it('adds, changes and deletes an own event', async () => {
    expect(Object.keys((await owner.post('/calendar/events', { title: ' ', day: 'soon', startTime: '25:00' })).body.error.fields).sort()).toEqual(['day', 'startTime', 'title']);
    const { event } = (await owner.post('/calendar/events', { title: 'Slab inspection', day: '2028-02-29', startTime: '09:30', projectId, notes: '' })).body;
    expect(event).toMatchObject({ startTime: '09:30', projectId, notes: null });
    expect((await month('2028-02')).items).toMatchObject([{ kind: 'site', time: '09:30', title: 'Slab inspection', detail: 'Lot 12', link: `/calendar/events/${event.id}` }]);
    expect((await owner.put(`/calendar/events/${event.id}`, { title: 'Slab inspection', day: '2028-06-01' })).body.event).toMatchObject({ day: '2028-06-01', startTime: null, projectId: null });
    expect((await month('2028-02')).items).toEqual([]);
    expect((await owner.del(`/calendar/events/${event.id}`)).status).toBe(204);
    expect((await owner.get(`/calendar/events/${event.id}`)).status).toBe(404);
  });

  it('is closed to other businesses and to people on site', async () => {
    const { event } = (await owner.post('/calendar/events', { title: 'Private', day: '2028-09-01' })).body;
    const stranger = as(await signedIn(app, request));
    expect((await month('2028-09', stranger)).items).toEqual([]);
    expect((await stranger.del(`/calendar/events/${event.id}`)).status).toBe(404);
    expect((await stranger.post('/calendar/events', { title: 'Visit', day: '2028-09-01', projectId })).body.error.fields.projectId).toBeTruthy();
    expect((await as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' })).get('/calendar')).status).toBe(403);
    expect((await month('nonsense')).items).toBeInstanceOf(Array);
  });
});
