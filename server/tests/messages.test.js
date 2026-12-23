// Messages with staff (3.15): one shared conversation per person, private to them and the office
import { describe, it, expect, afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1/messages${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post') };
};
let tenantId; let owner; let officeAdmin; let worker; let supervisor;
const write = (who, body, kind) => as(who).post(`/${worker.userId}`, { body, kind });
const open = async (who, search = '') => (await as(who).get(`/${worker.userId}${search}`)).body;
const row = async (who) => (await as(who).get('')).body.items.find((i) => i.id === worker.userId);
const told = async (who) => (await query(`SELECT body, link, read_at IS NOT NULL AS read FROM notifications WHERE user_id = $1 AND kind = 'message' ORDER BY created_at`, [who.userId])).rows;

beforeAll(async () => {
  tenantId = await createTenant();
  owner = await signedIn(app, request, { tenantId });
  officeAdmin = await signedIn(app, request, { tenantId, role: 'office_admin' });
  worker = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'abn' });
  supervisor = await signedIn(app, request, { tenantId, role: 'supervisor' });
});
beforeEach(async () => {
  for (const table of ['staff_messages', 'message_reads', 'notifications']) await query(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
  await query(`UPDATE memberships SET status = 'active' WHERE tenant_id = $1`, [tenantId]);
});
afterAll(async () => { await pool.end(); });

describe('Messages with staff', () => {
  it('goes both ways, in order, and the whole office shares it', async () => {
    expect((await write(owner, 'Can you start at 6?')).status).toBe(201);
    await write(worker, 'Yes');
    await write(officeAdmin, 'Thanks');
    const { person, messages } = await open(worker);
    expect(person.fullName).toBe('Test employee');
    expect(messages.map((m) => [m.authorName, m.body])).toEqual([['Test owner', 'Can you start at 6?'], ['Test employee', 'Yes'], ['Test office_admin', 'Thanks']]);
    expect((await open(owner)).messages).toEqual(messages);
    expect((await open(owner, `?after=${messages[1].id}`)).messages.map((m) => m.body)).toEqual(['Thanks']);
  });

  it('counts unread for each reader, and sends one notification for quick messages', async () => {
    await write(worker, 'Hello');
    await write(worker, 'Are you there?');
    expect((await row(owner)).unread).toBe(2);
    expect(await told(owner)).toEqual([{ body: 'Are you there?', link: `/messages/${worker.userId}`, read: false }]);
    const { messages } = await open(owner);
    expect((await as(owner).post(`/${worker.userId}/read`, { lastId: messages[1].id })).status).toBe(204);
    // An older tab never moves the mark back
    await as(owner).post(`/${worker.userId}/read`, { lastId: messages[0].id });
    expect((await row(owner)).unread).toBe(0);
    expect((await told(owner))[0].read).toBe(true);
    expect((await row(officeAdmin)).unread).toBe(2);
  });

  it('hides office notes from the worker', async () => {
    await write(owner, 'Called, sick today', 'note');
    expect((await open(worker)).messages).toEqual([]);
    expect(await told(worker)).toEqual([]);
    expect((await open(officeAdmin)).messages[0].kind).toBe('note');
    expect((await write(worker, 'x', 'note')).status).toBe(403);
  });

  it('is private: other staff, clients and other businesses find nothing', async () => {
    await write(worker, 'Private');
    for (const method of ['get', 'post']) expect((await as(supervisor)[method](`/${worker.userId}`, { body: 'x' })).status).toBe(404);
    expect((await as(supervisor).get('')).status).toBe(403);
    const other = await signedIn(app, request);
    expect((await as(other).get(`/${worker.userId}`)).status).toBe(404);
    expect((await as(other).get('')).body.items).toEqual([]);
    expect((await as(await signedIn(app, request, { tenantId, role: 'client' })).get('')).status).toBe(403);
    // The owner is not staff, so there is no conversation with them
    expect((await as(owner).get(`/${owner.userId}`)).status).toBe(404);
  });

  it('refuses empty text, and messages to someone who left', async () => {
    expect((await write(owner, '   ')).status).toBe(400);
    await write(owner, 'Last day Friday');
    await query(`UPDATE memberships SET status = 'deactivated' WHERE user_id = $1`, [worker.userId]);
    expect((await write(owner, 'Hello?')).body.error.code).toBe('PERSON_INACTIVE');
    expect((await row(owner)).lastBody).toBe('Last day Friday');
  });

  it('loads older messages page by page', async () => {
    await query(`INSERT INTO staff_messages (tenant_id, staff_id, author_id, body) SELECT $1, $2, $2, 'n' || g FROM generate_series(1, 60) g`, [tenantId, worker.userId]);
    const latest = await open(owner);
    expect([latest.messages.length, latest.messages.at(-1).body, latest.hasMore]).toEqual([50, 'n60', true]);
    const older = await open(owner, `?before=${latest.messages[0].id}`);
    expect([older.messages.length, older.messages[0].body, older.hasMore]).toEqual([10, 'n1', false]);
  });
});
