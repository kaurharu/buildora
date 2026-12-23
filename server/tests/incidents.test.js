// Incident reports (I3): the report, its witnesses and actions, and closing it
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
let office; let officeId; let supervisor; let supervisorId; let worker; let workerId; let projectId; let otherProjectId;
beforeAll(async () => {
  const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  const boss = await signedIn(app, request, { tenantId });
  const me = await signedIn(app, request, { tenantId, role: 'supervisor' });
  const lee = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  [office, supervisor, worker] = [boss, me, lee].map(as);
  [officeId, supervisorId, workerId] = [boss, me, lee].map((x) => x.userId);
  const project = async (name) => (await office.post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  projectId = await project('12 Wattle St');
  otherProjectId = await project('9 Reef Rd');
  for (const [id, role] of [[supervisorId, 'supervisor'], [workerId, 'worker']]) {
    await query('INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, $4)', [tenantId, projectId, id, role]);
  }
});
afterAll(async () => { await pool.end(); });

const body = (more) => ({ projectId, title: 'Fell from a ladder', severity: 'serious', happenedOn: todayLocal(), happenedAt: '09:30', description: 'The ladder slipped on wet tiles.', injured: 'Lee, left arm', ...more });
const report = async (who = supervisor, more) => (await who.post('/incidents', body(more))).body.incident;
const code = (res) => res.body.error.code;

describe('Incident reports (I3)', () => {
  it('goes from the report to actions, and is closed only when they are done', async () => {
    const { id, people } = await report();
    expect((await office.get('/notifications')).body.items[0]).toMatchObject({ title: 'Serious incident on 12 Wattle St', link: `/incidents/${id}` });
    expect(people.map((p) => p.id).sort()).toEqual([officeId, supervisorId].sort()); // no workers: they cannot open the report
    expect(code(await office.post(`/incidents/${id}/close`))).toBe('NO_ACTIONS');
    const { witnesses } = (await supervisor.post(`/incidents/${id}/witnesses`, { name: 'Jo Roof', contact: '0400 000 000' })).body.incident;
    expect(witnesses).toMatchObject([{ name: 'Jo Roof', statement: null }]);
    const { actions } = (await office.post(`/incidents/${id}/actions`, { task: 'Buy rubber feet for the ladders', assignedTo: supervisorId, dueOn: addDays(todayLocal(), 7) })).body.incident;
    expect((await supervisor.get('/notifications')).body.items[0]).toMatchObject({ title: 'Safety action for you', body: 'Buy rubber feet for the ladders' });
    expect(code(await office.post(`/incidents/${id}/close`))).toBe('ACTIONS_OPEN');
    await supervisor.put(`/incidents/${id}/actions/${actions[0].id}`, { done: true });
    expect((await supervisor.post(`/incidents/${id}/close`)).status).toBe(403);
    const closed = (await office.post(`/incidents/${id}/close`)).body.incident;
    expect(closed).toMatchObject({ status: 'closed', canChange: false, closedBy: 'Test owner', people: [] });
    for (const res of [
      await supervisor.put(`/incidents/${id}`, body()), await supervisor.post(`/incidents/${id}/witnesses`, { name: 'Late Person' }),
      await supervisor.del(`/incidents/${id}/witnesses/${witnesses[0].id}`), await office.put(`/incidents/${id}/actions/${actions[0].id}`, { done: false }),
      await office.post(`/incidents/${id}/photos`, { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 5 }),
    ]) expect(code(res)).toBe('INCIDENT_CLOSED');
    expect((await office.post(`/incidents/${id}/reopen`)).body.incident).toMatchObject({ status: 'open', closedAt: null });
  });

  it('keeps changes in the activity log, but no health details', async () => {
    const { id } = await report();
    await supervisor.put(`/incidents/${id}`, body({ severity: 'critical', injured: 'Lee, broken arm' }));
    const { items } = (await office.get('/audit?entityType=incident')).body;
    const entry = items.find((e) => e.entityId === id && e.action === 'update') ?? items.find((e) => e.summary.startsWith('Changed the incident'));
    expect(JSON.stringify(entry)).toContain('Critical');
    expect(JSON.stringify(items)).not.toContain('broken arm');
  });

  it('is only for the office and the supervisor of that project', async () => {
    const { id } = await report(office, { projectId: otherProjectId });
    expect((await supervisor.get(`/incidents/${id}`)).status).toBe(404);
    expect((await supervisor.get('/incidents')).body.items.map((i) => i.id)).not.toContain(id);
    expect((await supervisor.post('/incidents', body({ projectId: otherProjectId }))).body.error.fields.projectId).toBeTruthy();
    expect((await worker.get(`/incidents/${id}`)).status).toBe(403);
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/incidents/${id}`)).status).toBe(404);
    expect((await office.post(`/incidents/${id}/actions`, { task: 'Clean up', assignedTo: supervisorId, dueOn: todayLocal() })).body.error.fields.assignedTo).toBeTruthy();
    expect(code(await office.del(`/projects/${otherProjectId}`))).toBe('PROJECT_HAS_WHS');
  });

  it('remembers when the regulator was told, and takes photos', async () => {
    const { id } = await report();
    expect((await supervisor.put(`/incidents/${id}/regulator`, { toldOn: '', reference: 'W-1' })).body.error.fields.toldOn).toBe('Choose the day');
    expect((await supervisor.put(`/incidents/${id}/regulator`, { toldOn: addDays(todayLocal(), -1) })).body.error.fields.toldOn).toBe('This is before the incident');
    expect((await supervisor.put(`/incidents/${id}/regulator`, { toldOn: todayLocal(), reference: 'W-1' })).body.incident).toMatchObject({ regulatorToldOn: todayLocal(), regulatorReference: 'W-1' });
    const { fileId, upload } = (await supervisor.post(`/incidents/${id}/photos`, { fileName: 'ladder.jpg', mimeType: 'image/jpeg', sizeBytes: 50 })).body;
    await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(50), 'image/jpeg');
    expect((await supervisor.post(`/incidents/${id}/photos/${fileId}/confirm`)).body.incident.photos).toHaveLength(1);
  });

  it('shows a message on each wrong field', async () => {
    const wrong = async (more) => Object.keys((await supervisor.post('/incidents', body(more))).body.error.fields).sort();
    expect(await wrong({ title: '', severity: 'huge', happenedAt: '25:00', description: 'x' })).toEqual(['description', 'happenedAt', 'severity', 'title']);
    expect(await wrong({ happenedOn: addDays(todayLocal(), 1) })).toEqual(['happenedOn']);
  });
});
