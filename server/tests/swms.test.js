// SWMS library (I1): drafts, revisions that never change, sign-off, and the compliance gate (H1)
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { addDays, todayLocal } from '../src/lib/dates.js';
import { simulateBrowserUpload } from '../src/lib/storage.js';
import { createTenant, signedIn } from './helpers.js';

const as = ({ token }) => {
  const send = (method) => (url, body) => request(app)[method](`/api/v1${url}`).set('Authorization', `Bearer ${token}`).send(body);
  return { get: send('get'), post: send('post'), put: send('put'), del: send('delete') };
};
const STEP = { task: 'Paint the ceiling', hazards: 'Falling off the ladder', controls: 'Use a platform, never work alone' };
const text = (more) => ({ title: 'Painting at heights', steps: [STEP], gear: 'Helmet', reviewOn: addDays(todayLocal(), 365), ...more });
let main; let mainId; let worker; let workerId; let projectId; let tradeId;
beforeAll(async () => {
  mainId = await createTenant({ businessName: 'Harbour Build Co' });
  main = as(await signedIn(app, request, { tenantId: mainId }));
  const me = await signedIn(app, request, { tenantId: mainId, role: 'employee', employeeType: 'tfn' });
  worker = as(me);
  workerId = me.userId;
  projectId = (await main.post('/projects', { name: '12 Wattle St', startDate: '2027-01-11', targetEndDate: '2027-11-30' })).body.project.id;
  await query(`INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project) VALUES ($1, $2, $3, 'worker')`, [mainId, projectId, workerId]);
  tradeId = (await main.get('/trade-categories')).body.items.find((t) => t.name === 'Painter').id;
});
afterAll(async () => { await pool.end(); });

const draft = async (who = main) => (await who.post('/swms', { ...text(), tradeId })).body.swms;
async function published() {
  const s = await draft();
  return (await main.post(`/swms/${s.id}/publish`, { revisionId: s.draft.id })).body.swms;
}

describe('SWMS library (I1)', () => {
  it('keeps a draft private, then workers of the project read and sign it', async () => {
    const s = await draft();
    await main.put(`/swms/${s.id}/projects`, { projectIds: [projectId] });
    expect((await worker.get(`/swms/${s.id}`)).status).toBe(404);
    const live = (await main.post(`/swms/${s.id}/publish`, { revisionId: s.draft.id })).body.swms;
    expect(live).toMatchObject({ draft: null, current: { number: 1, state: 'valid' }, people: [{ id: workerId, signedAt: null }] });
    expect((await worker.get('/notifications')).body.items[0]).toMatchObject({ title: 'Read and sign a SWMS', link: `/swms/${s.id}` });
    expect((await worker.get('/swms/mine')).body.items).toMatchObject([{ id: s.id, signedAt: null }]);
    const signed = (await worker.post(`/swms/${s.id}/sign`, { revisionId: live.current.id })).body.swms;
    expect(signed.signedAt).toBeTruthy();
    expect(signed.people).toBeUndefined(); // a worker does not see who else signed
    expect((await main.get(`/swms/${s.id}`)).body.swms.people[0].signedAt).toBeTruthy();
    expect((await main.post(`/swms/${s.id}/sign`, { revisionId: live.current.id })).status).toBe(403);
  });

  it('asks for a new signature after a new revision, and keeps the old one as a record', async () => {
    const s = await published();
    await main.put(`/swms/${s.id}/projects`, { projectIds: [projectId] });
    await worker.post(`/swms/${s.id}/sign`, { revisionId: s.current.id });
    const next = (await main.put(`/swms/${s.id}/draft`, text({ steps: [STEP, STEP] }))).body.swms;
    expect(next).toMatchObject({ current: { number: 1 }, draft: { number: 2 } });
    expect((await main.post(`/swms/${s.id}/publish`, { revisionId: next.draft.id })).body.error.code).toBe('CHANGE_NOTE_MISSING');
    await main.put(`/swms/${s.id}/draft`, text({ steps: [STEP, STEP], changeNote: 'Added a step' }));
    const live = (await main.post(`/swms/${s.id}/publish`, { revisionId: next.draft.id })).body.swms;
    expect(live.people[0].signedAt).toBeNull();
    expect(live.revisions.map((r) => [r.number, r.status])).toEqual([[2, 'current'], [1, 'old']]);
    expect((await worker.post(`/swms/${s.id}/sign`, { revisionId: s.current.id })).body.error.code).toBe('SWMS_CHANGED');
    const old = (await main.get(`/swms/revisions/${s.current.id}`)).body.revision;
    expect(old.steps).toHaveLength(1);
    expect(old.signatures).toMatchObject([{ id: workerId }]);
  });

  it('never changes a published revision, not even in the database', async () => {
    const s = await published();
    await expect(query(`UPDATE swms_revisions SET title = 'Other' WHERE id = $1`, [s.current.id])).rejects.toThrow(/cannot be changed/);
    const file = { fileName: 'plan.pdf', mimeType: 'application/pdf', sizeBytes: 5 };
    expect((await main.post(`/swms/revisions/${s.current.id}/files`, file)).body.error.code).toBe('SWMS_PUBLISHED');
  });

  it('needs a step or a file, a good date and real steps', async () => {
    const s = (await main.post('/swms', { ...text({ steps: [] }), tradeId })).body.swms;
    expect((await main.post(`/swms/${s.id}/publish`, { revisionId: s.draft.id })).body.error.code).toBe('SWMS_EMPTY');
    const { fileId, upload } = (await main.post(`/swms/revisions/${s.draft.id}/files`, { fileName: 'plan.pdf', mimeType: 'application/pdf', sizeBytes: 5 })).body;
    await simulateBrowserUpload(upload.url.replace('memory://upload/', ''), Buffer.alloc(5), 'application/pdf');
    expect((await main.post(`/swms/revisions/${s.draft.id}/files/${fileId}/confirm`)).body.swms.draft.files).toMatchObject([{ name: 'plan.pdf', isPdf: true }]);
    expect((await main.post(`/swms/${s.id}/publish`, { revisionId: s.draft.id })).status).toBe(200);
    expect((await main.post('/swms', { ...text({ reviewOn: todayLocal() }), tradeId })).body.error.fields.reviewOn).toBeTruthy();
    expect(Object.keys((await main.post('/swms', { ...text({ steps: [{ ...STEP, hazards: '' }] }), tradeId })).body.error.fields)).toEqual(['steps.0.hazards']);
  });

  it('can delete a draft, archive and restore', async () => {
    const first = await draft();
    expect((await main.del(`/swms/${first.id}/draft`)).body.swms).toBeNull();
    expect((await main.get(`/swms/${first.id}`)).status).toBe(404);
    const s = await published();
    await main.put(`/swms/${s.id}/projects`, { projectIds: [projectId] });
    await main.post(`/swms/${s.id}/archive`);
    expect((await worker.get(`/swms/${s.id}`)).status).toBe(404);
    expect((await main.put(`/swms/${s.id}/draft`, text())).body.error.code).toBe('SWMS_ARCHIVED');
    expect((await main.get('/swms?status=archived')).body.items.map((x) => x.id)).toContain(s.id);
    expect((await main.post(`/swms/${s.id}/restore`)).body.swms.status).toBe('active');
  });

  it('is private to the business until a subcontractor shares it, and can be required (H1)', async () => {
    const subId = await createTenant({ businessName: 'Bright Painting' });
    const sub = as(await signedIn(app, request, { tenantId: subId }));
    await main.post('/subcontractors', { contractorId: subId });
    await main.put('/subcontractors/requirements', { required: ['swms'] });
    const documents = async () => (await main.get(`/subcontractors/${subId}/documents`)).body.documents;
    await main.post(`/subcontractors/${subId}/documents/ask`);
    const s = await draft(sub);
    expect((await main.get(`/swms/${s.id}`)).status).toBe(404);
    await sub.post(`/document-requests/${mainId}/share`);
    expect(await documents()).toMatchObject({ ok: false, items: [{ key: 'swms', state: 'missing' }] });
    expect((await main.get(`/swms/${s.id}`)).status).toBe(404); // still a draft
    await sub.post(`/swms/${s.id}/publish`, { revisionId: s.draft.id });
    expect(await documents()).toMatchObject({ ok: true, items: [{ number: 'Painting at heights, revision 1', swmsId: s.id, file: null }] });
    const seen = (await main.get(`/swms/${s.id}`)).body.swms;
    expect(seen).toMatchObject({ access: 'shared', businessName: 'Bright Painting', current: { title: 'Painting at heights' } });
    expect(seen.people).toBeUndefined();
    expect((await main.post(`/swms/${s.id}/archive`)).status).toBe(404);
    await sub.post(`/document-requests/${mainId}/unshare`);
    expect((await main.get(`/swms/${s.id}`)).status).toBe(404);
  });
});
