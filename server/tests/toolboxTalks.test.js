// Toolbox talks (I2): signatures, a photo, and a record that cannot change
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const INK = 'M10 20L30 40L50 20M60 20L70 90';
let office; let supervisor; let supervisorId; let workerId; let projectId; let otherProjectId;
beforeAll(async () => {
  const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  office = as(await signedIn(app, request, { tenantId }));
  const me = await signedIn(app, request, { tenantId, role: 'supervisor' });
  supervisor = as(me);
  supervisorId = me.userId;
  workerId = (await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' })).userId;
  const project = async (name) => (await office.post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  projectId = await project('12 Wattle St');
  otherProjectId = await project('9 Reef Rd');
  for (const [id, role] of [[supervisorId, 'supervisor'], [workerId, 'worker']]) {
    await query('INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, $4)', [tenantId, projectId, id, role]);
  }
});
afterAll(async () => { await pool.end(); });

const body = (more) => ({ projectId, heldOn: todayLocal(), topic: 'Working in the heat', notes: 'Drink water', ...more });
const start = async (more) => (await supervisor.post('/toolbox-talks', body(more))).body.talk;
async function addPhoto(id) {
  const { fileId, upload } = (await supervisor.post(`/toolbox-talks/${id}/photos`, { fileName: 'group.jpg', mimeType: 'image/jpeg', sizeBytes: 50 })).body;
  await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(50), 'image/jpeg');
  return supervisor.post(`/toolbox-talks/${id}/photos/${fileId}/confirm`);
}

describe('Toolbox talks (I2)', () => {
  it('needs signatures and a photo, and is fixed after finishing', async () => {
    const { id, people } = await start();
    expect(people.map((p) => p.id).sort()).toEqual([supervisorId, workerId].sort());
    expect((await supervisor.post(`/toolbox-talks/${id}/finish`)).body.error.code).toBe('SIGNATURE_MISSING');
    const signed = (await supervisor.post(`/toolbox-talks/${id}/attendees`, { userId: workerId, signature: INK })).body.talk;
    expect(signed.attendees).toMatchObject([{ name: 'Test employee', company: null, signature: INK }]);
    expect(signed.people.map((p) => p.id)).toEqual([supervisorId]);
    expect((await supervisor.post(`/toolbox-talks/${id}/attendees`, { userId: workerId, signature: INK })).body.error.code).toBe('ALREADY_SIGNED');
    await supervisor.post(`/toolbox-talks/${id}/attendees`, { name: 'Jo Roof', company: 'Top Roofs', signature: INK });
    expect((await supervisor.put(`/toolbox-talks/${id}`, body())).body.error.code).toBe('TALK_SIGNED');
    expect((await supervisor.post(`/toolbox-talks/${id}/finish`)).body.error.code).toBe('PHOTO_MISSING');
    const { photos } = (await addPhoto(id)).body.talk;
    const done = (await supervisor.post(`/toolbox-talks/${id}/finish`)).body.talk;
    expect(done).toMatchObject({ canChange: false, signed: 2, people: [] });
    for (const res of [
      await office.del(`/toolbox-talks/${id}`), await supervisor.post(`/toolbox-talks/${id}/attendees`, { name: 'Late Person', signature: INK }),
      await supervisor.del(`/toolbox-talks/${id}/attendees/${done.attendees[0].id}`), await supervisor.del(`/toolbox-talks/${id}/photos/${photos[0].id}`),
    ]) expect(res.body.error.code).toBe('TALK_FINISHED');
    expect((await office.del(`/projects/${projectId}`)).body.error.code).toBe('PROJECT_HAS_WHS');
  });

  it('accepts only lines as a signature', async () => {
    const { id } = await start();
    for (const signature of ['', 'M1 1', 'M1 1L2 2"><script>', 'M1 1L2000 2', undefined]) {
      expect((await supervisor.post(`/toolbox-talks/${id}/attendees`, { name: 'Jo Roof', signature })).body.error.fields.signature).toBeTruthy();
    }
    expect((await supervisor.post(`/toolbox-talks/${id}/attendees`, { signature: INK })).body.error.fields.name).toBe('Write the full name');
    const stranger = await signedIn(app, request);
    expect((await supervisor.post(`/toolbox-talks/${id}/attendees`, { userId: stranger.userId, signature: INK })).body.error.fields.userId).toBeTruthy();
  });

  it('keeps supervisors to their own projects and strangers out', async () => {
    expect((await supervisor.post('/toolbox-talks', body({ projectId: otherProjectId }))).body.error.fields.projectId).toBeTruthy();
    const { id } = (await office.post('/toolbox-talks', body({ projectId: otherProjectId }))).body.talk;
    expect((await supervisor.get(`/toolbox-talks/${id}`)).status).toBe(404);
    expect((await supervisor.get('/toolbox-talks')).body.items.map((t) => t.id)).not.toContain(id);
    expect((await office.get('/toolbox-talks')).body.items.map((t) => t.id)).toContain(id);
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/toolbox-talks/${id}`)).status).toBe(404);
  });

  it('can be changed or deleted before it is finished, on a day that makes sense', async () => {
    const { id } = await start();
    expect((await supervisor.put(`/toolbox-talks/${id}`, body({ topic: 'Ladders' }))).body.talk.topic).toBe('Ladders');
    const { attendees } = (await supervisor.post(`/toolbox-talks/${id}/attendees`, { name: 'Jo Roof', signature: INK })).body.talk;
    expect((await supervisor.del(`/toolbox-talks/${id}/attendees/${attendees[0].id}`)).body.talk.attendees).toEqual([]);
    expect((await supervisor.del(`/toolbox-talks/${id}`)).status).toBe(204);
    expect((await supervisor.post('/toolbox-talks', body({ heldOn: addDays(todayLocal(), 1) }))).body.error.fields.heldOn).toBeTruthy();
  });
});
