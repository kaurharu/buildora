// Early warning when a project gets too slow (C4)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { runProjectJobs } from '../src/jobs/projectJobs.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { forecast, nextWarning } from '../src/lib/forecast.js';
import { signedIn } from './helpers.js';

const base = { status: 'in_progress', jobsTotal: 50, jobsDone: 20, doneLately: 14, startDate: '2027-01-01', targetEndDate: '2027-05-01', today: '2027-03-02' };

describe('The forecast', () => {
  it('divides the open jobs by the speed of the last 4 weeks', () => {
    // 14 jobs in 28 days is one every 2 days: 30 open jobs take 60 days
    expect(forecast(base)).toEqual({ stalled: false, finish: '2027-05-01', lateDays: 0, jobsPerWeek: 3.5 });
    expect(forecast({ ...base, doneLately: 7 })).toMatchObject({ finish: '2027-06-30', lateDays: 60 });
    // A young project is measured over its own days only
    expect(forecast({ ...base, startDate: '2027-02-17', jobsDone: 14 })).toMatchObject({ jobsPerWeek: 7 });
  });
  it('says nothing too early, and tells when the work stands still', () => {
    expect(forecast({ ...base, today: '2027-01-10' })).toBeNull();
    expect(forecast({ ...base, jobsDone: 2, doneLately: 2 })).toBeNull();
    expect(forecast({ ...base, jobsDone: 50 })).toBeNull();
    expect(forecast({ ...base, status: 'completed' })).toBeNull();
    expect(forecast({ ...base, doneLately: 0 })).toMatchObject({ stalled: true, finish: null });
  });
  it('warns from 7 days late, and only again when it is 14 days worse or was in time between', () => {
    const at = (lateDays) => ({ stalled: false, lateDays, finish: addDays('2027-05-01', lateDays) });
    let told = { finish: null, stalled: false };
    const warnings = [5, 8, 6, 9, 21, 22, 3, 8, 0, 8].map((late) => {
      const { warn, ...next } = nextWarning(at(late), told);
      told = next;
      return warn ? late : '-';
    });
    expect(warnings).toEqual(['-', 8, '-', '-', '-', 22, '-', '-', '-', 8]);
  });
});

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put') };
};
const today = todayLocal();
const nine = (days) => new Date(`${addDays(today, days)}T09:00:00+10:00`);
let owner; let supervisor; let id; let jobs;
beforeAll(async () => {
  owner = as(await signedIn(app, request));
  supervisor = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' }));
  id = (await owner.post('/projects', { name: 'Lot 12', startDate: addDays(today, -40), targetEndDate: addDays(today, 20) })).body.project.id;
  const stage = (await owner.post(`/projects/${id}/stages`, { name: 'Frame' })).body.stages[0].id;
  let view;
  for (let n = 1; n <= 12; n += 1) view = (await owner.post(`/stages/${stage}/jobs`, { title: `Job ${n}` })).body;
  jobs = view.stages[0].jobs.map((j) => j.id);
  await owner.post(`/projects/${id}/assignments`, { userId: supervisor.userId });
});
afterAll(async () => { await pool.end(); });

describe('Early warning (C4)', () => {
  const run = async (days = 0) => (await runProjectJobs({ now: nine(days), tenantId: owner.tenantId })).lateWarnings;
  const newest = async (who) => (await who.get('/notifications')).body.items[0];
  const doneOn = (list, days) => query('UPDATE jobs SET done_at = $2 WHERE id = ANY($1)', [list, nine(days)]);

  it('warns the office and the supervisor once, also when two servers run together', async () => {
    for (const job of jobs.slice(0, 4)) await owner.put(`/jobs/${job}/done`);
    await doneOn(jobs.slice(0, 4), -3);
    // 4 jobs in 28 days: the other 8 take 56 days, and only 20 are left
    expect((await owner.get(`/projects/${id}`)).body.project.forecast).toEqual({ stalled: false, finish: addDays(today, 56), lateDays: 36, jobsPerWeek: 1 });
    expect((await Promise.all([run(), run()])).sort()).toEqual([0, 1]);
    expect(await run()).toBe(0);
    for (const who of [owner, supervisor]) expect(await newest(who)).toMatchObject({ kind: 'forecast', title: 'Lot 12 may finish 36 days late', link: `/projects/${id}` });
    expect((await runProjectJobs({ now: new Date(`${today}T20:00:00+10:00`), tenantId: owner.tenantId })).lateWarnings).toBe(0);
  });

  it('starts again after the project was in time, and tells once that work stands still', async () => {
    for (const job of jobs.slice(4, 10)) await owner.put(`/jobs/${job}/done`);
    expect((await owner.get(`/projects/${id}`)).body.project.forecast.lateDays).toBeLessThan(0);
    expect(await run()).toBe(0);
    expect((await query('SELECT late_told_finish FROM projects WHERE id = $1', [id])).rows[0].late_told_finish).toBeNull();
    expect(await run(40)).toBe(1);
    expect(await run(41)).toBe(0);
    expect(await newest(owner)).toMatchObject({ title: 'Lot 12 stands still', body: 'No job was finished in the last 4 weeks. 2 are still open.' });
  });

  it('is not shown to clients', async () => {
    const client = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'client' }));
    await owner.post(`/projects/${id}/assignments`, { userId: client.userId });
    expect((await client.get(`/projects/${id}`)).body.project).not.toHaveProperty('forecast');
  });
});
