// Site inductions (I4): writing, signing, doing it again, and the notices before the end
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { runInductionJobs } from '../src/jobs/inductionJobs.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token, userId, tenantId }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { userId, tenantId, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const text = (more) => ({ points: ['Wear a helmet', 'No alcohol on site'], emergency: 'Meet at the front gate. Call 000.', validMonths: 12, version: 0, ...more });
const signature = 'M10 20L30 40';
const code = (res) => res.body.error.code;
const titles = async (who) => (await who.get('/notifications')).body.items.map((n) => n.title);

let tenantId;
const join = (projectId, who, role = 'worker') => query('INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, $4)', [tenantId, projectId, who.userId, role]);
let office; let supervisor; let worker; let late;
beforeAll(async () => {
  tenantId = await createTenant({ businessName: 'Harbour Build Co' });
  const make = async (options) => as(await signedIn(app, request, { tenantId, ...options }));
  office = await make();
  supervisor = await make({ role: 'supervisor' });
  worker = await make({ role: 'employee', employeeType: 'tfn' });
  late = await make({ role: 'employee', employeeType: 'abn' });
});
afterAll(async () => { await pool.end(); });

async function site(name) {
  const { id } = (await office.post('/projects', { name, startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project;
  await join(id, worker);
  await join(id, supervisor, 'supervisor');
  return id;
}

describe('Site inductions (I4)', () => {
  it('is written by the office and signed by the team, and keeps the text that was signed', async () => {
    const id = await site('12 Wattle St');
    const url = `/inductions/${id}`;
    expect((await supervisor.put(url, text())).status).toBe(403);
    expect((await office.put(url, text())).body).toMatchObject({ canEdit: true, induction: { version: 1 }, mine: null });
    expect(await titles(worker)).toContain('Do the site induction of 12 Wattle St');
    expect((await worker.get(url)).body).toMatchObject({ canSign: true, mine: { state: 'todo' }, people: null, canEdit: false });
    expect(code(await worker.post(`${url}/sign`, { version: 9, signature }))).toBe('INDUCTION_CHANGED');
    expect((await worker.post(`${url}/sign`, { version: 1, signature: '<script>' })).status).toBe(400);
    expect((await office.post(`${url}/sign`, { version: 1, signature })).status).toBe(403);
    const done = (await worker.post(`${url}/sign`, { version: 1, signature })).body;
    expect(done).toMatchObject({ canSign: false, mine: { state: 'valid' } });
    await worker.post(`${url}/sign`, { version: 1, signature }); // a double tap
    expect((await worker.get(url)).body.records).toHaveLength(1);
    expect((await office.get('/inductions')).body.items.find((p) => p.id === id)).toMatchObject({ people: 2, done: 1, mine: null });
    expect((await supervisor.get(url)).body.people.map((p) => p.state).sort()).toEqual(['todo', 'valid']);

    // A small change keeps the signatures; an important one asks everybody again
    await office.put(url, text({ version: 1, points: ['Wear a helmet and gloves'] }));
    expect((await worker.get(url)).body.mine.state).toBe('valid');
    expect(code(await office.put(url, text({ version: 1 })))).toBe('INDUCTION_CHANGED');
    await office.put(url, text({ version: 2, points: ['New crane on site'], everyoneAgain: true }));
    expect((await worker.get(url)).body.mine).toMatchObject({ state: 'todo', expiresOn: null });
    expect((await titles(worker)).filter((t) => t === 'Do the site induction of 12 Wattle St')).toHaveLength(2);
    const record = (await office.get(`/inductions/records/${done.records[0].id}`)).body.record;
    expect(record).toMatchObject({ points: ['Wear a helmet', 'No alcohol on site'], signature });
    expect(code(await office.del(`/projects/${id}`))).toBe('PROJECT_HAS_WHS');
  });

  it('is private to the team and the business', async () => {
    const id = await site('9 Reef Rd');
    await office.put(`/inductions/${id}`, text());
    const { records } = (await worker.post(`/inductions/${id}/sign`, { version: 1, signature })).body;
    const stranger = as(await signedIn(app, request));
    for (const who of [late, stranger]) {
      expect((await who.get(`/inductions/${id}`)).status).toBe(404);
      expect((await who.get(`/inductions/records/${records[0].id}`)).status).toBe(404);
      expect((await who.get('/inductions')).body.items.map((p) => p.id)).not.toContain(id);
    }
    expect((await stranger.put(`/inductions/${id}`, text())).status).toBe(404);
    expect((await supervisor.post(`/inductions/${id}/sign`, { version: 1, signature })).body.records).toHaveLength(2); // a supervisor sees the whole team
    expect((await worker.get(`/inductions/${id}`)).body.records).toHaveLength(1);
  });

  it('tells people who joined later, and everyone before and after it ends, each time once', async () => {
    const id = await site('3 Palm Ave');
    await office.put(`/inductions/${id}`, text({ validMonths: 3 }));
    const { expiresOn } = (await worker.post(`/inductions/${id}/sign`, { version: 1, signature })).body.mine;
    await join(id, late);
    const run = (day, time = '09:00') => runInductionJobs({ now: new Date(`${day}T${time}:00+10:00`), tenantId }).then((r) => r.inductionNotices);
    const today = todayLocal();
    expect(await run(today, '05:00')).toBe(0); // nobody wants a message at five in the morning
    await run(today);
    expect(await titles(late)).toContain('Do the site induction of 3 Palm Ave');
    expect(await run(today)).toBe(0);
    expect(await run(addDays(expiresOn, -15))).toBe(0);
    expect(await run(addDays(expiresOn, -14))).toBe(1);
    expect(await run(expiresOn)).toBe(0);
    expect(await run(addDays(expiresOn, 1))).toBe(1);
    expect(await titles(worker)).toEqual(expect.arrayContaining(['Your induction for 3 Palm Ave ends soon', 'Your induction for 3 Palm Ave has expired']));

    // Near the end it can be done again, and then it counts from today
    await query('UPDATE induction_records SET expires_on = $2, signed_at = now() - interval \'80 days\' WHERE user_id = $1 AND induction_id = (SELECT id FROM site_inductions WHERE project_id = $3)', [worker.userId, addDays(today, 10), id]);
    expect((await worker.get(`/inductions/${id}`)).body).toMatchObject({ canSign: true, mine: { state: 'expiring' } });
    expect((await worker.post(`/inductions/${id}/sign`, { version: 1, signature })).body.mine).toMatchObject({ state: 'valid', expiresOn });
  });

  it('shows a message on each wrong field', async () => {
    const id = await site('5 Coral St');
    const res = await office.put(`/inductions/${id}`, text({ points: ['Wear a helmet', ' '], emergency: '', validMonths: 5 }));
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['emergency', 'points.1', 'validMonths']);
  });
});
