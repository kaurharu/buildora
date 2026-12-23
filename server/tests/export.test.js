// The full data export: complete, and never with the data of another business
import { inflateRawSync } from 'node:zlib';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { storage } from '../src/lib/storage.js';
import { csvLine } from '../src/lib/csv.js';
import { EXPORTED, NOT_EXPORTED, RENAMED } from '../src/modules/export/tables.js';
import { PASSWORD, createTenant, signedIn } from './helpers.js';

const URL = '/api/v1/export';
const get = (who, path = '') => request(app).get(URL + path).set('Authorization', `Bearer ${who.token}`);
const post = (who, path, body) => request(app).post(URL + path).set('Authorization', `Bearer ${who.token}`).send(body)
  .buffer(true).parse((res, cb) => { const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => cb(null, Buffer.concat(parts))); });

// Reads a ZIP through its table of contents: { name: text }
function unzip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const files = {};
  let at = buffer.readUInt32LE(end + 16);
  for (let n = buffer.readUInt16LE(end + 10); n > 0; n -= 1) {
    const [method, packed, nameLength, extra, comment, start] = [buffer.readUInt16LE(at + 10), buffer.readUInt32LE(at + 20), buffer.readUInt16LE(at + 28), buffer.readUInt16LE(at + 30), buffer.readUInt16LE(at + 32), buffer.readUInt32LE(at + 42)];
    const from = start + 30 + buffer.readUInt16LE(start + 26) + buffer.readUInt16LE(start + 28);
    const body = buffer.subarray(from, from + packed);
    files[buffer.toString('utf8', at + 46, at + 46 + nameLength)] = (method ? inflateRawSync(body) : body).toString('utf8');
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

let owner, office, other, projectId;
const addProject = async (who, name) => (await query(
  `INSERT INTO projects (tenant_id, name, start_date, target_end_date, status, created_by) VALUES ($1, $2, '2027-01-01', '2027-06-01', 'in_progress', $3) RETURNING id`, [who.tenantId, name, who.userId])).rows[0].id;

beforeAll(async () => {
  const person = async (tenantId, role) => ({ ...(await signedIn(app, request, { tenantId, role })), tenantId });
  const [mine, theirs] = [await createTenant({ businessName: 'Export Builders' }), await createTenant({ businessName: 'Neighbour Builders' })];
  [owner, office, other] = [await person(mine, 'owner'), await person(mine, 'office_admin'), await person(theirs, 'owner')];
  projectId = await addProject(owner, 'Mine "Wharf", No 1');
  await addProject(other, 'Secret of the neighbour');
  const path = `test/${projectId}.jpg`;
  await storage.upload(path, Buffer.from('photo bytes'), 'image/jpeg');
  await query(
    `INSERT INTO files (tenant_id, entity_type, entity_id, project_id, kind, storage_path, original_name, mime_type, size_bytes, status, uploaded_by)
     VALUES ($1, 'project', $2, $2, 'photo', $3, '../front.jpg', 'image/jpeg', 11, 'ready', $4), ($1, 'project', $2, $2, 'photo', $3 || 'x', 'lost.jpg', 'image/jpeg', 11, 'ready', $4)`, [mine, projectId, path, owner.userId]);
});
afterAll(() => pool.end());

describe('Full data export', () => {
  it('knows every table of the database', async () => {
    const { rows } = await query(`SELECT table_name AS name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`);
    const known = new Set([...EXPORTED.map(([name]) => name), ...RENAMED, ...NOT_EXPORTED]);
    expect(rows.map((r) => r.name).filter((n) => !known.has(n))).toEqual([]);
  });

  it('needs the owner and their password', async () => {
    expect((await get(office)).status).toBe(403);
    expect((await post(office, '/lists', { password: PASSWORD })).status).toBe(403);
    expect((await post(owner, '/lists', { password: 'Wrong12345' })).status).toBe(400);
  });

  it('gives every list, and nothing of another business', async () => {
    const res = await post(owner, '/lists', { password: PASSWORD });
    expect(res.status).toBe(200);
    const files = unzip(res.body);
    expect(Object.keys(files)).toHaveLength(EXPORTED.length + 1);
    expect(files['projects.csv']).toContain('"Mine ""Wharf"", No 1"');
    expect(files['people.csv']).toContain(office.email);
    const all = Object.values(files).join('\n');
    expect(all).not.toContain('Secret of the neighbour');
    expect(all).not.toContain('Neighbour Builders');
    expect(all).not.toMatch(/\$2[aby]\$/); // no password hash
    expect(all).not.toMatch(/password_hash|storage_path|refresh_token/);
    const { rows } = await query(`SELECT summary FROM audit_log WHERE tenant_id = $1 AND entity_type = 'export'`, [owner.tenantId]);
    expect(rows).toEqual([{ summary: 'Downloaded all lists of the business' }]);
  });

  it('gives the files of a project, with a note about one that is lost', async () => {
    expect((await get(owner)).body.groups).toEqual([{ projectId, name: 'Mine "Wharf", No 1', files: 2, bytes: 22 }]);
    const files = unzip((await post(owner, '/files', { password: PASSWORD, projectId })).body);
    const names = Object.keys(files);
    expect(names).toHaveLength(3);
    expect(files[names.find((n) => n.endsWith('front.jpg'))]).toBe('photo bytes');
    expect(names.some((n) => n.includes('..' + '/'))).toBe(false);
    expect(files['README.txt']).toMatch(/1 of 2 files[\s\S]*lost\.jpg/);
    expect((await post(other, '/files', { password: PASSWORD, projectId })).status).toBe(404);
  });

  it('writes cells that a spreadsheet does not run', () => {
    expect(csvLine(['=1+1', '-5.00', '+61 400', null, { a: 1 }, true])).toBe(`"'=1+1","-5.00","'+61 400","","{""a"":1}","true"\r\n`);
  });
});
