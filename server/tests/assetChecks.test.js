// Services and papers of assets (G3): due days, history, reminders, and the block for ended papers
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { runAssetJobs } from '../src/jobs/assetJobs.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { signedIn } from './helpers.js';

const as = (who) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${who.token}`).send(body);
  return { ...who, get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const day = (n) => addDays(todayLocal(), n);
let owner;
beforeAll(async () => { owner = as(await signedIn(app, request)); });
afterAll(async () => { await pool.end(); });
const newAsset = async (who, name) => (await who.post('/assets', { name, category: 'vehicle' })).body.asset.id;
const add = async (who, assetId, more) => (await who.post(`/assets/${assetId}/checks`, { kind: 'service', title: 'Oil change', dueOn: day(60), repeatMonths: 6, ...more })).body.check;

describe('Services and papers (G3)', () => {
  it('keeps the due day and the history, and lists the most urgent first', async () => {
    const id = await newAsset(owner, 'Work ute');
    const oil = await add(owner, id);
    expect(oil).toMatchObject({ assetNumber: 'A-001', state: 'ok', log: [], files: [] });
    const rego = await add(owner, id, { kind: 'paper', title: 'Rego', dueOn: day(3), repeatMonths: 12 });
    expect(rego.state).toBe('soon');
    expect((await owner.get('/asset-checks')).body.items.map((k) => k.title)).toEqual(['Rego', 'Oil change']);
    expect((await owner.post(`/asset-checks/${oil.id}/done`, { doneOn: day(1), nextDue: day(90) })).body.error.fields.doneOn).toBeTruthy();
    expect((await owner.post(`/asset-checks/${oil.id}/done`, { doneOn: day(0), nextDue: day(0) })).body.error.fields.nextDue).toBeTruthy();
    const after = (await owner.post(`/asset-checks/${oil.id}/done`, { doneOn: day(-1), nextDue: day(180), note: 'New filter' })).body.check;
    expect(after).toMatchObject({ dueOn: day(180), log: [{ dueOn: day(60), doneOn: day(-1), note: 'New filter' }] });
    expect((await owner.put(`/asset-checks/${oil.id}`, { title: 'Big service', dueOn: day(100), repeatMonths: '' })).body.check).toMatchObject({ title: 'Big service', repeatMonths: null, suggestedNext: null });
    expect((await owner.del(`/asset-checks/${oil.id}`)).status).toBe(204);
    expect((await owner.get(`/assets/${id}/checks`)).body.items).toHaveLength(1);
  });

  it('suggests the last day of a shorter month', async () => {
    const paper = await add(owner, await newAsset(owner, 'Trailer'), { kind: 'paper', title: 'Rego', dueOn: '2099-01-31', repeatMonths: 1 });
    expect(paper.suggestedNext).toBe('2099-02-28');
  });

  it('keeps a file of the paper', async () => {
    const { id } = await add(owner, await newAsset(owner, 'Van'), { kind: 'paper', title: 'Insurance' });
    const { fileId, upload } = (await owner.post(`/asset-checks/${id}/files`, { fileName: 'policy.pdf', mimeType: 'application/pdf', sizeBytes: 100 })).body;
    await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(100), 'application/pdf');
    expect((await owner.post(`/asset-checks/${id}/files/${fileId}/confirm`)).body.check.files).toMatchObject([{ name: 'policy.pdf', isPdf: true }]);
  });

  it('reminds the office once before and once after the day, and again after a renewal', async () => {
    const boss = as(await signedIn(app, request));
    const rego = await add(boss, await newAsset(boss, 'Truck'), { kind: 'paper', title: 'Rego', dueOn: '2027-03-31' });
    const run = async (date, time = '09:00') => (await runAssetJobs({ now: new Date(`${date}T${time}:00+10:00`), tenantId: boss.tenantId })).assetReminders;
    const newest = async () => (await boss.get('/notifications')).body.items[0];
    expect(await run('2027-03-16')).toBe(0);
    expect(await run('2027-03-17', '06:00')).toBe(0);
    expect(await Promise.all([run('2027-03-17'), run('2027-03-17')]).then(([a, b]) => a + b)).toBe(1); // two servers at once
    expect(await newest()).toMatchObject({ title: 'Rego of A-001 Truck ends soon', link: `/asset-checks/${rego.id}` });
    expect(await run('2027-03-31')).toBe(0);
    expect(await run('2027-04-01')).toBe(1);
    expect((await newest()).title).toBe('Rego of A-001 Truck has ended');
    expect(await run('2027-04-02')).toBe(0);
    await boss.put(`/asset-checks/${rego.id}`, { title: 'Rego', dueOn: '2028-03-31', repeatMonths: 12 });
    expect(await run('2028-03-20')).toBe(1);
  });

  it('stops a machine with an ended paper from going out, but only warns about a late service', async () => {
    const id = await newAsset(owner, 'Mini excavator');
    const projectId = (await owner.post('/projects', { name: '12 Wattle St', startDate: '2026-01-05', targetEndDate: '2029-11-30' })).body.project.id;
    await owner.post(`/assets/${id}/bookings`, { projectId, firstDay: day(0), lastDay: day(1) });
    await add(owner, id, { dueOn: day(-5) });
    const paper = await add(owner, id, { kind: 'paper', title: 'Insurance', dueOn: day(-1) });
    const refused = await owner.post('/equipment', { assetId: id, projectId });
    expect(refused.body.error).toMatchObject({ code: 'PAPER_EXPIRED', message: expect.stringContaining('Insurance ended on') });
    await owner.post(`/asset-checks/${paper.id}/done`, { doneOn: day(0), nextDue: day(365) });
    expect((await owner.post('/equipment', { assetId: id, projectId })).body.checkout.lateServices).toEqual([{ title: 'Oil change', dueOn: day(-5) }]);
  });

  it('is closed to other businesses and to people on site', async () => {
    const id = await newAsset(owner, 'Roller');
    const check = await add(owner, id);
    const stranger = as(await signedIn(app, request));
    expect((await stranger.get(`/asset-checks/${check.id}`)).status).toBe(404);
    expect((await stranger.post(`/assets/${id}/checks`, { kind: 'service', title: 'Mine', dueOn: day(1) })).status).toBe(404);
    expect((await as(await signedIn(app, request, { tenantId: owner.tenantId, role: 'supervisor' })).get('/asset-checks')).status).toBe(403);
  });
});
