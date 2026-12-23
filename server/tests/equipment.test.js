// Equipment check-out and check-in (G2): booked first, photos as evidence, one holder at a time
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { signedIn } from './helpers.js';

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), del: send('delete') };
};
const day = (n) => addDays(todayLocal(), n);
let owner; let supervisor; let otherSupervisor; let wattle; let ridge;
async function newProject(name, person) {
  const { id } = (await owner.post('/projects', { name, startDate: '2026-01-05', targetEndDate: '2029-11-30' })).body.project;
  await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project, created_by) VALUES ($1, $2, $3, 'supervisor', $4)`, [owner.tenantId, id, person.userId, owner.userId]);
  return id;
}
beforeAll(async () => {
  owner = as(await signedIn(app, request));
  supervisor = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' }));
  otherSupervisor = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' }));
  wattle = await newProject('12 Wattle St', supervisor);
  ridge = await newProject('Lot 9 Ridge Rd', otherSupervisor);
});
afterAll(async () => { await pool.end(); });

async function booked(name, projectId = wattle, lastDay = day(2)) {
  const { id } = (await owner.post('/assets', { name, category: 'machine' })).body.asset;
  const { bookings } = (await owner.post(`/assets/${id}/bookings`, { projectId, firstDay: day(0), lastDay })).body;
  return { id, bookingId: bookings[0].id };
}
async function addPhoto(who, id, folder) {
  const { fileId, upload } = (await who.post(`/equipment/${id}/${folder}`, { fileName: 'side.jpg', mimeType: 'image/jpeg', sizeBytes: 100 })).body;
  await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(100), 'image/jpeg');
  return (await who.post(`/equipment/${id}/${folder}/${fileId}/confirm`)).body.checkout;
}
const start = (who, assetId, projectId = wattle) => who.post('/equipment', { assetId, projectId });

describe('Equipment (G2)', () => {
  it('goes out and comes back with photos, and tells the office about damage', async () => {
    const { id: assetId } = await booked('Mini excavator');
    expect((await supervisor.get('/notifications')).body.items[0]).toMatchObject({ title: 'A-001 Mini excavator is booked for 12 Wattle St', link: '/equipment' });
    expect((await supervisor.get('/equipment')).body.ready).toMatchObject([{ assetId, assetNumber: 'A-001', lastDay: day(2) }]);
    const { id } = (await start(supervisor, assetId)).body.checkout;
    expect((await supervisor.post(`/equipment/${id}/out`, { condition: 'good' })).body.error.code).toBe('PHOTO_MISSING');
    const photo = (await addPhoto(supervisor, id, 'out-photos')).outPhotos[0];
    expect((await supervisor.post(`/equipment/${id}/out`, { condition: 'good' })).body.checkout).toMatchObject({ status: 'out', outCondition: 'good', dueBack: day(2), overdue: false });
    // From now on the first photos are evidence
    expect((await supervisor.del(`/equipment/${id}/out-photos/${photo.id}`)).status).toBe(409);
    expect((await supervisor.post(`/equipment/${id}/in`, { condition: 'damaged' })).body.error.fields.note).toBe('Describe the damage');
    expect((await supervisor.post(`/equipment/${id}/in`, { condition: 'damaged', note: 'Broken light' })).body.error.code).toBe('PHOTO_MISSING');
    await addPhoto(supervisor, id, 'in-photos');
    const back = (await supervisor.post(`/equipment/${id}/in`, { condition: 'damaged', note: 'Broken light' })).body.checkout;
    expect(back).toMatchObject({ status: 'back', inCondition: 'damaged', outPhotos: [{ name: 'side.jpg' }], inPhotos: [{ name: 'side.jpg' }] });
    expect((await owner.get('/notifications')).body.items[0]).toMatchObject({ title: 'A-001 Mini excavator came back damaged', body: 'Broken light', link: `/equipment/${id}` });
    expect((await owner.get(`/assets/${assetId}/checkouts`)).body.items).toMatchObject([{ id, status: 'back' }]);
    expect((await supervisor.post(`/equipment/${id}/in`, { condition: 'good' })).status).toBe(409);
  });

  it('needs a booking for today, and gives a machine to one project at a time', async () => {
    const { id: free } = (await owner.post('/assets', { name: 'Trailer', category: 'vehicle' })).body.asset;
    expect((await start(supervisor, free)).body.error.code).toBe('NOT_BOOKED');
    const { id: assetId, bookingId } = await booked('Roller');
    const both = await Promise.all([start(supervisor, assetId), start(owner, assetId)]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await owner.del(`/assets/bookings/${bookingId}`)).body.error.code).toBe('ASSET_OUT');
    const { id } = both.find((r) => r.status === 201).body.checkout;
    expect((await supervisor.del(`/equipment/${id}`)).status).toBe(204);
    expect((await supervisor.get('/equipment')).body.ready.map((r) => r.assetName)).toContain('Roller');
    expect((await owner.del(`/assets/bookings/${bookingId}`)).status).toBe(200);
  });

  it('shows a machine that did not come back in time, and does not let it be archived', async () => {
    const { id: assetId, bookingId } = await booked('Generator', wattle, day(0));
    const { id } = (await start(supervisor, assetId)).body.checkout;
    await addPhoto(supervisor, id, 'out-photos');
    await supervisor.post(`/equipment/${id}/out`, { condition: 'worn' });
    await query('UPDATE asset_checkouts SET due_back = $2 WHERE id = $1', [id, day(-1)]);
    await query('DELETE FROM asset_bookings WHERE id = $1', [bookingId]);
    expect((await owner.get('/equipment')).body.out).toMatchObject([{ id, overdue: true }]);
    expect((await owner.post(`/assets/${assetId}/archive`)).body.error.code).toBe('ASSET_OUT');
  });

  it('shows a supervisor only their own projects, and workers and other businesses nothing', async () => {
    const { id: assetId } = await booked('Scissor lift', ridge);
    expect((await supervisor.get('/equipment')).body.ready.map((r) => r.assetName)).not.toContain('Scissor lift');
    expect((await start(supervisor, assetId, ridge)).body.error.fields.projectId).toBe('Choose one of your projects');
    const { id } = (await start(otherSupervisor, assetId, ridge)).body.checkout;
    const stranger = as(await signedIn(app, request));
    for (const who of [supervisor, stranger]) expect((await who.get(`/equipment/${id}`)).status).toBe(404);
    const worker = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'employee' }));
    expect((await worker.get('/equipment')).status).toBe(403);
  });
});
