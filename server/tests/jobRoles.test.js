// Job roles: a list to choose from, several for each person
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn, uniqueEmail } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put') };
};
const person = (extra) => ({ fullName: 'Jordan Mills', email: uniqueEmail('jordan'), role: 'employee', employeeType: 'tfn', ...extra });
const record = { jobTitle: 'Senior Carpenter', startedOn: '', employmentBasis: 'casual', jobReady: false };
let tenantId; let owner;

beforeAll(async () => {
  tenantId = await createTenant();
  owner = as(await signedIn(app, request, { tenantId }));
});
afterAll(async () => { await pool.end(); });

describe('Job roles', () => {
  it('gives the list to people who manage staff, and to nobody else', async () => {
    const { items } = (await owner.get('/job-roles')).body;
    expect(items.length).toBeGreaterThan(60);
    expect(items).toContainEqual({ name: 'Carpenter', group: 'Carpentry and joinery' });
    const role = async (options) => (await as(await signedIn(app, request, { tenantId, ...options })).get('/job-roles')).status;
    expect(await role({ role: 'office_admin', areas: ['users'] })).toBe(200);
    expect(await role({ role: 'office_admin', areas: ['quotes'] })).toBe(403);
    for (const r of ['supervisor', 'employee', 'client']) expect(await role({ role: r })).toBe(403);
  });

  it('saves several roles with a new login, each once and in the order of the list', async () => {
    const made = await owner.post('/users', person({ jobRoles: ['Forklift Operator', 'Carpenter', 'Carpenter'] }));
    expect(made.status).toBe(201);
    const url = `/employees/${made.body.user.id}`;
    expect((await owner.get(url)).body.employee).toMatchObject({ jobRoles: ['Carpenter', 'Forklift Operator'], jobTitle: null });
    expect((await owner.get('/employees')).body.items.find((e) => e.id === made.body.user.id).jobRoles).toHaveLength(2);

    // The job title stays its own field, and a save without roles leaves them alone
    expect((await owner.put(url, record)).body.employee).toMatchObject({ jobTitle: 'Senior Carpenter', jobRoles: ['Carpenter', 'Forklift Operator'] });
    expect((await owner.put(url, { ...record, jobRoles: ['Painter'] })).body.employee.jobRoles).toEqual(['Painter']);
    expect((await owner.get('/audit?type=employee')).body.items[0]).toMatchObject({ before: { jobRoles: 'Carpenter, Forklift Operator' }, after: { jobRoles: 'Painter' } });
    expect((await owner.put(url, { ...record, jobRoles: [] })).body.employee.jobRoles).toEqual([]);
  });

  it('refuses a role that is not on the list, and then creates no login', async () => {
    const input = person({ jobRoles: ['Carpenter', 'Astronaut'] });
    const res = await owner.post('/users', input);
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('jobRoles');
    expect((await query('SELECT 1 FROM users WHERE email = $1', [input.email])).rowCount).toBe(0);
  });

  it('keeps the roles of a person who joins with a code', async () => {
    const other = await signedIn(app, request, { role: 'employee', employeeType: 'abn' });
    const invited = (await owner.post('/users', person({ email: other.email, jobRoles: ['Welder and Boilermaker'] }))).body;
    expect(invited.waiting).toBe(true);
    const code = invited.invitation.message.match(/code: (\S+)/)[1];
    const [invitation] = (await as(other).get('/auth/workspaces')).body.invitations;
    expect((await as(other).post(`/auth/team-invitations/${invitation.id}/accept`, { code })).status).toBe(200);
    expect((await owner.get(`/employees/${other.userId}`)).body.employee.jobRoles).toEqual(['Welder and Boilermaker']);
  });
});
