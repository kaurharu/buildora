// Documents of one worker: the worker and the office see them, nobody else
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

const URL = '/api/v1/person-documents';
const as = ({ token }) => {
  const auth = (req) => req.set('Authorization', `Bearer ${token}`);
  return { get: (q = '') => auth(request(app).get(URL + q)), post: (path, body) => auth(request(app).post(URL + path)).send(body), del: (id) => auth(request(app).delete(`${URL}/${id}`)) };
};
const pdf = { title: 'Employment contract', category: 'contract', fileName: 'contract.pdf', mimeType: 'application/pdf', sizeBytes: 50 };
let office, jordan, sam, stranger;

async function upload(person, body) {
  const start = await as(person).post('', body);
  expect(start.status).toBe(201);
  await simulateBrowserUpload(start.body.upload.url.replace('memory://upload/', ''), Buffer.alloc(50), body.mimeType);
  return as(person).post(`/${start.body.id}/confirm`);
}

beforeAll(async () => {
  const tenantId = await createTenant();
  office = await signedIn(app, request, { tenantId });
  jordan = await signedIn(app, request, { tenantId, role: 'employee', employeeType: 'tfn' });
  sam = await signedIn(app, request, { tenantId, role: 'supervisor' });
  stranger = await signedIn(app, request);
});
afterAll(() => pool.end());

describe('Documents of a worker', () => {
  it('goes from the office to one worker, who gets a notification', async () => {
    const done = await upload(office, { ...pdf, userId: jordan.userId });
    expect(done.body.items).toMatchObject([{ title: 'Employment contract', category: 'contract', canDelete: true }]);
    const mine = (await as(jordan).get()).body;
    expect(mine.items).toMatchObject([{ title: 'Employment contract', canDelete: false }]);
    expect(mine.items[0].url).toBeTruthy();
    const { rows } = await query('SELECT title, link FROM notifications WHERE user_id = $1', [jordan.userId]);
    expect(rows).toEqual([{ title: 'The office added a document for you', link: '/my-documents' }]);
    expect((await as(jordan).del(mine.items[0].id)).status).toBe(403);
  });

  it('stays hidden from other workers and other businesses', async () => {
    const [doc] = (await as(jordan).get()).body.items;
    expect((await as(sam).get()).body.items).toEqual([]);
    for (const person of [sam, stranger]) {
      expect((await as(person).get(`?userId=${jordan.userId}`)).status).toBe(404);
      expect((await as(person).post('', { ...pdf, userId: jordan.userId })).status).toBe(404);
      expect((await as(person).del(doc.id)).status).toBe(404);
    }
  });

  it('goes from a worker to the office, and the worker can delete it again', async () => {
    const done = await upload(jordan, { ...pdf, title: 'First aid course', category: 'certificate' });
    const doc = done.body.items.find((d) => d.title === 'First aid course');
    const { rows } = await query('SELECT link FROM notifications WHERE user_id = $1', [office.userId]);
    expect(rows).toEqual([{ link: `/employees/${jordan.userId}` }]);
    expect((await as(jordan).del(doc.id)).body.items.map((d) => d.title)).toEqual(['Employment contract']);
  });

  it('does not list a file that never arrived, and refuses a wrong type', async () => {
    const start = await as(jordan).post('', { ...pdf, title: 'Lost file' });
    expect((await as(jordan).post(`/${start.body.id}/confirm`)).body.error.code).toBe('UPLOAD_MISSING');
    expect((await as(jordan).get()).body.items).toHaveLength(1);
    expect((await as(jordan).post('', { ...pdf, fileName: 'tool.exe', mimeType: 'application/x-msdownload' })).status).toBe(400);
  });
});
