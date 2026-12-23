// Defects (H7): reported on a project, put right by a subcontractor or the own team, then checked
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, giveDocuments, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
let main; let mainId; let sub; let subId; let other; let otherId; let projectId; let jobId; let otherJobId;
async function acceptedJob(contractorId, contractor, trade) {
  await main.post('/subcontractors', { contractorId });
  await giveDocuments(mainId, contractorId);
  const tradeId = (await main.get('/trade-categories')).body.items.find((t) => t.name === trade).id;
  const { id } = (await main.post(`/projects/${projectId}/work-packages`, { tradeId, subcontractorId: contractorId, scope: 'Work', agreedPrice: '1000', retentionPct: '10' })).body.workPackage;
  await main.post(`/work-packages/${id}/send`);
  await contractor.post(`/jobs-for-others/${id}/accept`, { sentAt: (await contractor.get(`/jobs-for-others/${id}`)).body.job.sentAt });
  return id;
}
beforeAll(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  subId = await createTenant({ businessName: 'Bright Painting' });
  otherId = await createTenant({ businessName: 'Top Roofs' });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  sub = as(await signedIn(app, request, { tenantId: subId }));
  other = as(await signedIn(app, request, { tenantId: otherId }));
  projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  jobId = await acceptedJob(subId, sub, 'Painter');
  otherJobId = await acceptedJob(otherId, other, 'Roofer');
});
afterAll(async () => { await pool.end(); });

const report = async (more) => (await main.post(`/projects/${projectId}/defects`, { title: 'Paint is peeling', place: 'Bedroom 2', workPackageId: jobId, ...more })).body.defect;
const newest = async (who) => (await who.get('/notifications')).body.items[0];
async function addPhoto(who, id, folder) {
  const { fileId, upload } = (await who.post(`/defects/${id}/${folder}`, { fileName: 'wall.jpg', mimeType: 'image/jpeg', sizeBytes: 100 })).body;
  await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(100), 'image/jpeg');
  return who.post(`/defects/${id}/${folder}/${fileId}/confirm`);
}

describe('Defects (H7)', () => {
  it('goes from the report to the repair, back once, and is closed after the check', async () => {
    const { id } = await report();
    expect(await newest(sub)).toMatchObject({ title: 'Harbour Build Co reported a defect', link: `/defects/${id}` });
    expect((await addPhoto(main, id, 'photos')).body.defect.photos).toHaveLength(1);
    expect((await sub.get(`/defects/${id}`)).body.defect).toMatchObject({ isMain: false, canFix: true, canCheck: false, projectId: null, photos: [{ name: 'wall.jpg', url: expect.any(String) }] });
    expect((await addPhoto(sub, id, 'fix-photos')).body.defect.fixPhotos).toHaveLength(1);
    expect((await sub.post(`/defects/${id}/fixed`, { note: 'Sanded and painted' })).body.defect.status).toBe('fixed');
    expect((await newest(main)).title).toBe('Bright Painting fixed a defect. Please check it.');
    expect((await main.get(`/defects/${id}`)).body.defect.fixPhotos).toHaveLength(1);

    expect((await main.post(`/defects/${id}/reopen`, { note: '' })).body.error.fields.note).toBe('Write what is still wrong');
    await main.post(`/defects/${id}/reopen`, { note: 'One corner is missing' });
    expect((await newest(sub)).body).toBe('Paint is peeling: One corner is missing');
    await sub.post(`/defects/${id}/fixed`, {});
    const closed = (await main.post(`/defects/${id}/close`, {})).body.defect;
    expect(closed.events.map((e) => e.kind)).toEqual(['reported', 'fixed', 'reopened', 'fixed', 'closed']);
    expect((await main.post(`/defects/${id}/close`, {})).status).toBe(409);
    const ids = async (group) => (await main.get(`/projects/${projectId}/defects?group=${group}`)).body.items.map((d) => d.id);
    expect(await ids('closed')).toContain(id);
    expect(await ids('open')).not.toContain(id);
  });

  it('lets each side do only its own part, and strangers nothing', async () => {
    const { id } = await report();
    expect((await main.post(`/defects/${id}/fixed`, {})).body.error.code).toBe('NOT_YOURS_TO_FIX');
    expect((await main.post(`/defects/${id}/fix-photos`, { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 5 })).body.error.code).toBe('NOT_YOURS_TO_FIX');
    for (const res of [
      await sub.post(`/defects/${id}/close`, {}), await sub.put(`/defects/${id}`, { title: 'Nothing wrong' }), await sub.post(`/defects/${id}/reopen`, { note: 'abc' }),
      await sub.post(`/defects/${id}/photos`, { fileName: 'a.jpg', mimeType: 'image/jpeg', sizeBytes: 5 }), await other.get(`/defects/${id}`), await other.post(`/defects/${id}/fixed`, {}),
    ]) expect(res.status).toBe(404);
    expect((await sub.get(`/defects/job/${jobId}`)).body.items.map((d) => d.id)).toContain(id);
    expect((await other.get(`/defects/job/${jobId}`)).body.items).toEqual([]);
    expect((await sub.get(`/projects/${projectId}/defects`)).status).toBe(404);
  });

  it('can move to someone else, who does not see the story of the first one', async () => {
    const { id } = await report();
    await addPhoto(sub, id, 'fix-photos');
    await main.put(`/defects/${id}`, { title: 'Water behind the paint', workPackageId: otherJobId });
    expect((await newest(sub)).title).toBe('A defect is no longer yours');
    expect((await sub.get(`/defects/${id}`)).status).toBe(404);
    const seen = (await other.get(`/defects/${id}`)).body.defect;
    expect(seen).toMatchObject({ canFix: true, trade: 'Roofer', fixPhotos: [] });
    expect(seen.events).toMatchObject([{ kind: 'assigned', note: 'Top Roofs' }]);
    expect((await main.get(`/defects/${id}`)).body.defect.events).toHaveLength(2);
  });

  it('works for a supervisor on their own projects, and for the own team', async () => {
    const me = await signedIn(app, request, { tenantId: mainId, role: 'supervisor' });
    const supervisor = as(me);
    const body = { title: 'Door does not close', dueOn: addDays(todayLocal(), -1) };
    expect((await supervisor.post(`/projects/${projectId}/defects`, body)).status).toBe(404);
    const { id: hidden } = await report();
    expect((await supervisor.get(`/defects/${hidden}`)).status).toBe(404);
    await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, 'supervisor')`, [mainId, projectId, me.userId]);
    const { defect } = (await supervisor.post(`/projects/${projectId}/defects`, body)).body;
    expect(defect).toMatchObject({ subName: null, overdue: true, canFix: true, canCheck: true });
    expect((await newest(main)).title).toBe('New defect for your own team');
    await supervisor.post(`/defects/${defect.id}/fixed`, {});
    expect((await main.post(`/defects/${defect.id}/close`, {})).body.defect.status).toBe('closed');
    const worker = as(await signedIn(app, request, { tenantId: mainId, role: 'employee' }));
    expect((await worker.get(`/defects/${defect.id}`)).status).toBe(403);
  });

  it('needs an accepted job, warns on a claim, and blocks deleting the project', async () => {
    const tradeId = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Tiler').id;
    const planned = (await main.post(`/projects/${projectId}/work-packages`, { tradeId, subcontractorId: subId })).body.workPackage.id;
    const wrong = await main.post(`/projects/${projectId}/defects`, { title: '', workPackageId: planned });
    expect(Object.keys(wrong.body.error.fields)).toEqual(['title']);
    expect((await main.post(`/projects/${projectId}/defects`, { title: 'Loose tile', workPackageId: planned })).body.error.fields.workPackageId).toMatch(/accepted a job/);

    await report();
    await query(`UPDATE tenants SET abn = '51824753556' WHERE id = $1`, [subId]);
    await sub.post(`/jobs-for-others/${jobId}/start`);
    const { claim } = (await sub.post('/progress-claims', { jobId, kind: 'progress', percentDone: 50, total: '450.00', dueOn: addDays(todayLocal(), 14), paymentDetails: 'BSB 000-000' })).body;
    expect((await main.get(`/progress-claims/${claim.id}`)).body.claim.openDefects).toBeGreaterThan(0);

    const empty = (await main.post('/projects', { name: 'Small job', startDate: '2027-01-11', targetEndDate: '2027-02-28' })).body.project.id;
    const { defect } = (await main.post(`/projects/${empty}/defects`, { title: 'Broken window' })).body;
    expect((await main.del(`/projects/${empty}`)).body.error.code).toBe('PROJECT_HAS_DEFECTS');
    await query(`UPDATE projects SET status = 'closed' WHERE id = $1`, [empty]);
    expect((await main.post(`/defects/${defect.id}/close`, {})).body.error.code).toBe('PROJECT_CLOSED');
  });
});
