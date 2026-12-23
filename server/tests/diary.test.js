// The site diary (1.24)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { signedIn } from './helpers.js';

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const today = todayLocal();
let owner; let supervisor; let wattle; let reef;
beforeAll(async () => {
  owner = as(await signedIn(app, request));
  supervisor = as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' }));
  const project = async (name) => (await owner.post('/projects', { name, startDate: '2026-01-05', targetEndDate: '2029-11-30' })).body.project.id;
  wattle = await project('12 Wattle St');
  reef = await project('9 Reef Rd');
  await owner.post(`/projects/${wattle}/assignments`, { userId: supervisor.userId });
});
afterAll(async () => { await pool.end(); });
const write = (more, who = supervisor) => who.post('/diary', { projectId: wattle, day: today, weather: 'rain', hoursLost: '1.5', notes: 'The crane came late. Slab poured.', ...more });

describe('Site diary (1.24)', () => {
  it('is written with a photo, and shows who clocked in that day', async () => {
    const { userId } = await signedIn(app, request, { tenantId: owner.tenantId, role: 'employee', employeeType: 'tfn' });
    await query(`INSERT INTO time_entries (tenant_id, user_id, project_id, work_date, clocked_in_at) VALUES ($1, $2, $3, $4, now())`, [owner.tenantId, userId, wattle, today]);
    const { entry } = (await write()).body;
    expect(entry).toMatchObject({ projectName: '12 Wattle St', weather: 'rain', hoursLost: 1.5, crew: 1, canChange: true, photos: [] });
    const { fileId, upload } = (await supervisor.post(`/diary/${entry.id}/photos`, { fileName: 'slab.jpg', mimeType: 'image/jpeg', sizeBytes: 50 })).body;
    await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(50), 'image/jpeg');
    expect((await supervisor.post(`/diary/${entry.id}/photos/${fileId}/confirm`)).body.entry.photos).toHaveLength(1);
    expect((await owner.get('/diary?q=CRANE')).body.items).toMatchObject([{ id: entry.id, photoCount: 1, canChange: false }]);
    expect((await owner.get(`/diary?project=${reef}`)).body.items).toEqual([]);
    expect((await owner.del(`/projects/${wattle}`)).body.error.code).toMatch(/^PROJECT_HAS_/);
  });

  it('can be corrected until the end of the next day, and only by the writer', async () => {
    const { id } = (await write({ weather: '', hoursLost: '' })).body.entry;
    const text = { day: today, weather: 'sunny', hoursLost: '', notes: 'Frame started.' };
    expect((await owner.put(`/diary/${id}`, text)).body.error.code).toBe('DIARY_FIXED');
    const wroteDaysAgo = (n) => query(`UPDATE diary_entries SET created_at = $2 WHERE id = $1`, [id, new Date(`${addDays(today, -n)}T23:30:00+10:00`)]);
    await wroteDaysAgo(1);
    expect((await supervisor.put(`/diary/${id}`, text)).body.entry).toMatchObject({ notes: 'Frame started.', hoursLost: null });
    await wroteDaysAgo(2);
    expect((await supervisor.get(`/diary/${id}`)).body.entry.canChange).toBe(false);
    for (const res of [await supervisor.put(`/diary/${id}`, text), await supervisor.del(`/diary/${id}`), await supervisor.post(`/diary/${id}/photos`, { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 5 })]) {
      expect(res.body.error.code).toBe('DIARY_FIXED');
    }
  });

  it('checks what is typed, and keeps to the own sites', async () => {
    expect(Object.keys((await write({ notes: ' ', hoursLost: '25', weather: 'snow' })).body.error.fields).sort()).toEqual(['hoursLost', 'notes', 'weather']);
    expect((await write({ day: addDays(today, 1) })).body.error.fields.day).toBeTruthy();
    expect((await write({ day: addDays(today, -8) })).body.error.fields.day).toBeTruthy();
    expect((await write({ projectId: reef })).body.error.fields.projectId).toBeTruthy();
    const { id } = (await write({ projectId: reef, notes: 'Office visit' }, owner)).body.entry;
    expect((await supervisor.get(`/diary/${id}`)).status).toBe(404);
    expect((await supervisor.get('/diary?q=Office')).body.items).toEqual([]);
    expect((await as(await signedIn(app, request)).get(`/diary/${id}`)).status).toBe(404);
    expect((await owner.del(`/diary/${id}`)).status).toBe(204);
  });

  it('keeps a project that has equipment bookings', async () => {
    const asset = (await owner.post('/assets', { name: 'Mini excavator', category: 'machine' })).body.asset.id;
    await owner.post(`/assets/${asset}/bookings`, { projectId: reef, firstDay: today, lastDay: today });
    expect((await owner.del(`/projects/${reef}`)).body.error.code).toBe('PROJECT_HAS_EQUIPMENT');
  });
});
