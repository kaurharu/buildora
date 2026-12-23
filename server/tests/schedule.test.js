// The timeline of a project (1.10): the mathematics first, then the plan in the database
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { firstPlan, inOrder, pushLater, withSpareDays } from '../src/modules/schedule/plan.js';
import { signedIn } from './helpers.js';

const s = (id, startsOn, endsOn, ...afterIds) => ({ id, startsOn, endsOn, afterIds });

describe('The mathematics of the timeline', () => {
  it('finds the critical stages: the longest way from start to end', () => {
    // After the frame, the roof takes 10 days and the plumbing 4. Both must end before the fit-out.
    const plan = inOrder([
      s('fitout', '2027-02-21', '2027-02-25', 'roof', 'plumbing'), s('frame', '2027-02-01', '2027-02-10'),
      s('roof', '2027-02-11', '2027-02-20', 'frame'), s('plumbing', '2027-02-11', '2027-02-14', 'frame'), s('idea', null, null),
    ]);
    const { finish, spare } = withSpareDays(plan);
    expect(finish).toBe('2027-02-25');
    expect(Object.fromEntries(spare)).toEqual({ fitout: 0, roof: 0, plumbing: 6, frame: 0 });
  });

  it('pushes only what has to move, and uses up a gap first', () => {
    const moved = pushLater(inOrder([s('a', '2027-02-01', '2027-02-12'), s('b', '2027-02-11', '2027-02-13', 'a'), s('c', '2027-02-20', '2027-02-21', 'b')]));
    expect(moved.map((x) => [x.id, x.startsOn, x.endsOn])).toEqual([['a', '2027-02-01', '2027-02-12'], ['b', '2027-02-13', '2027-02-15'], ['c', '2027-02-20', '2027-02-21']]);
    expect(inOrder([s('a', null, null, 'b'), s('b', null, null, 'a')])).toBeNull();
  });

  it('makes a first plan that fills the project exactly', () => {
    const stages = [{ id: 'a', jobsTotal: 1 }, { id: 'b', jobsTotal: 0 }, { id: 'c', jobsTotal: 6 }];
    const plan = firstPlan(stages, '2027-02-01', '2027-02-28');
    expect([plan[0].startsOn, plan[2].endsOn]).toEqual(['2027-02-01', '2027-02-28']);
    expect(plan[2].startsOn).toBe('2027-02-09');
    expect(plan.map((x) => x.afterIds)).toEqual([[], ['a'], ['b']]);
    expect(firstPlan(stages, '2027-02-01', '2027-02-01').at(-1).endsOn).toBe('2027-02-03');
  });
});

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
let owner;
beforeAll(async () => { owner = as(await signedIn(app, request)); });
afterAll(async () => { await pool.end(); });
async function newProject(...names) {
  const { id } = (await owner.post('/projects', { name: 'Lot 12', startDate: '2027-02-01', targetEndDate: '2027-02-28' })).body.project;
  for (const name of names) await owner.post(`/projects/${id}/stages`, { name });
  return id;
}

describe('Timeline (1.10)', () => {
  it('makes a first plan, moves a stage and everything that waits for it', async () => {
    const id = await newProject('Slab', 'Frame', 'Roof', 'Paint');
    expect((await owner.get(`/schedule/projects/${id}`)).body).toMatchObject({ finish: null, canEdit: true });
    const first = (await owner.post(`/schedule/projects/${id}/first-plan`)).body;
    expect(first.finish).toBe('2027-02-28');
    expect(first.stages.map((x) => [x.startsOn, x.spareDays])).toEqual([['2027-02-01', 0], ['2027-02-08', 0], ['2027-02-15', 0], ['2027-02-22', 0]]);
    expect((await owner.post(`/schedule/projects/${id}/first-plan`)).body.error.code).toBe('HAS_PLAN');

    const [slab, frame, roof, paint] = first.stages;
    const later = (await owner.put(`/schedule/stages/${frame.id}`, { startsOn: '2027-02-08', endsOn: '2027-02-17', afterIds: [slab.id] })).body;
    expect(later).toMatchObject({ movedOthers: 2, heldBack: false, finish: '2027-03-03' });
    // Not before the slab is ready
    const early = (await owner.put(`/schedule/stages/${frame.id}`, { startsOn: '2027-02-03', endsOn: '2027-02-05', afterIds: [slab.id] })).body;
    expect(early).toMatchObject({ heldBack: true, movedOthers: 0 });
    expect(early.stages[1]).toMatchObject({ startsOn: '2027-02-08', endsOn: '2027-02-10', spareDays: 7 });

    const circle = await owner.put(`/schedule/stages/${slab.id}`, { startsOn: '2027-02-01', endsOn: '2027-02-02', afterIds: [paint.id] });
    expect(circle.body.error.fields.afterIds).toMatch(/wait for each other/);
    expect((await owner.put(`/schedule/stages/${slab.id}`, { startsOn: '2027-02-05', endsOn: '2027-02-02', afterIds: [] })).body.error.fields.endsOn).toBeTruthy();
    // A stage that is gone leaves no broken links
    await owner.del(`/stages/${roof.id}`);
    expect((await owner.get(`/schedule/projects/${id}`)).body.stages.find((x) => x.id === paint.id).afterIds).toEqual([]);
  });

  it('keeps to one project, one business and the supervisors of the project', async () => {
    const id = await newProject('Slab');
    const other = await newProject('Frame');
    const stageOf = async (project) => (await owner.get(`/schedule/projects/${project}`)).body.stages[0].id;
    const days = { startsOn: '2027-02-01', endsOn: '2027-02-02' };
    expect((await owner.put(`/schedule/stages/${await stageOf(id)}`, { ...days, afterIds: [await stageOf(other)] })).body.error.fields.afterIds).toBeTruthy();
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/schedule/projects/${id}`)).status).toBe(404);
    expect((await stranger.put(`/schedule/stages/${await stageOf(id)}`, { ...days, afterIds: [] })).status).toBe(404);
    const supervisor = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' }));
    expect((await supervisor.put(`/schedule/stages/${await stageOf(id)}`, { ...days, afterIds: [] })).status).toBe(404);
    await owner.post(`/projects/${id}/assignments`, { userId: supervisor.userId });
    expect((await supervisor.put(`/schedule/stages/${await stageOf(id)}`, { ...days, afterIds: [] })).body.finish).toBe('2027-02-02');
    await owner.post(`/projects/${id}/close`);
    expect((await owner.put(`/schedule/stages/${await stageOf(id)}`, { ...days, afterIds: [] })).body.error.code).toBe('PROJECT_CLOSED');
  });
});
