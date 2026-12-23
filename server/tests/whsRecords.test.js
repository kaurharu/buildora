// The safety records of a project (I5): everything together, the PDF, and that nothing can be deleted
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token, userId }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { userId, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
afterAll(async () => { await pool.end(); });
const signature = 'M10 20L30 40L50 10';

describe('WHS records of a project (I5)', () => {
  it('brings everything together, also after closing, and refuses to delete it', async () => {
    const tenantId = await createTenant({ businessName: 'Harbour Build Co' });
    const office = as(await signedIn(app, request, { tenantId }));
    const worker = as(await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' }));
    const project = async (name) => (await office.post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
    const id = await project('12 Wattle St');
    const other = await project('9 Reef Rd');
    await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, 'worker')`, [tenantId, id, worker.userId]);

    const incident = (await office.post('/incidents', { projectId: id, title: 'Fell from a ladder', severity: 'serious', happenedOn: todayLocal(), happenedAt: '09:30', description: 'The ladder slipped.' })).body.incident;
    await office.post(`/incidents/${incident.id}/witnesses`, { name: 'Jo Roof', statement: 'It was wet.' });
    await office.post(`/incidents/${incident.id}/actions`, { task: 'Buy ladders', assignedTo: office.userId, dueOn: todayLocal() });
    const talk = (await office.post('/toolbox-talks', { projectId: id, topic: 'Working in the heat', heldOn: todayLocal() })).body.talk;
    await office.post(`/toolbox-talks/${talk.id}/attendees`, { userId: worker.userId, signature });
    await query('UPDATE toolbox_talks SET finished_at = now() WHERE id = $1', [talk.id]);
    await office.put(`/inductions/${id}`, { points: ['Wear a helmet'], emergency: 'Meet at the gate', validMonths: 12, version: 0 });
    await worker.post(`/inductions/${id}/sign`, { version: 1, signature });

    // A SWMS stays in the records after it is taken off the project
    const { rows: [trade] } = await query(`SELECT id FROM trade_categories WHERE status = 'active' LIMIT 1`);
    const { rows: [{ day }] } = await query(`SELECT (current_date + 100)::text AS day`);
    const swms = (await office.post('/swms', { tradeId: trade.id, title: 'Painting at heights', reviewOn: day, steps: [{ task: 'Climb', hazards: 'Fall', controls: 'Harness' }] })).body.swms;
    await office.post(`/swms/${swms.id}/publish`, { revisionId: swms.draft.id });
    await office.put(`/swms/${swms.id}/projects`, { projectIds: [id] });
    expect((await worker.post(`/swms/${swms.id}/sign`, { revisionId: swms.draft.id })).status).toBe(200);
    await office.put(`/swms/${swms.id}/projects`, { projectIds: [] });

    const { items } = (await office.get('/whs-records')).body;
    expect(items.find((p) => p.id === id)).toMatchObject({ incidents: 1, talks: 1, inductions: 1, swms: 1 });
    expect(items.find((p) => p.id === other)).toMatchObject({ incidents: 0, talks: 0, inductions: 0, swms: 0 });
    const open = (await office.get(`/whs-records/${id}`)).body;
    expect(open).toMatchObject({ keepUntil: null, keepYears: 7, talks: [{ signed: 1, finished: true }], swms: [{ title: 'Painting at heights', number: 1, signed: 1 }] });
    expect(JSON.stringify(open)).not.toContain(signature);

    await query(`UPDATE projects SET status = 'closed', closed_at = now() WHERE id = $1`, [id]);
    expect((await office.get(`/whs-records/${id}`)).body.keepUntil.slice(0, 4)).toBe(String(Number(todayLocal().slice(0, 4)) + 7));
    const pdf = await office.get(`/whs-records/${id}/pdf`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toContain('WHS-records-12-Wattle-St.pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

    for (const table of ['incidents', 'toolbox_talks', 'induction_records', 'swms_signatures', 'swms_revisions']) {
      await expect(query(`DELETE FROM ${table} WHERE ${table === 'swms_signatures' ? 'user_id = $1' : 'tenant_id = $1'}`, [table === 'swms_signatures' ? worker.userId : tenantId])).rejects.toThrow('Safety records cannot be deleted');
    }
  });

  it('is only for the office of this business', async () => {
    const boss = await signedIn(app, request);
    const office = as(boss);
    const { id } = (await office.post('/projects', { name: 'Private', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project;
    expect((await as(await signedIn(app, request)).get(`/whs-records/${id}`)).status).toBe(404);
    expect((await as(await signedIn(app, request, { tenantId: boss.tenantId, role: 'supervisor' })).get(`/whs-records/${id}`)).status).toBe(403);
    expect((await office.get(`/whs-records/${id}/pdf`)).status).toBe(200); // an empty one works too
    expect((await office.del(`/projects/${id}`)).status).toBe(204);
  });
});
