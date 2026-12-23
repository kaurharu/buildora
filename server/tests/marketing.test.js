// Project brochures (J1) and PDF templates (J3)
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterAll, beforeAll } from 'vitest';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool, query } from '../src/db/pool.js';
import { simulateBrowserUpload, storage } from '../src/lib/storage.js';
import { createTenant, createUser, PASSWORD, signedIn } from './helpers.js';

const V1 = '/api/v1';
const as = (token) => {
  const auth = (r) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => auth(request(app).get(V1 + url)),
    post: (url, body) => auth(request(app).post(V1 + url)).send(body),
    put: (url, body) => auth(request(app).put(V1 + url)).send(body),
    delete: (url) => auth(request(app).delete(V1 + url)),
  };
};
const LOGO = readFileSync(new URL('../src/assets/marketing/logo.png', import.meta.url));
const JPG = readFileSync(new URL('../src/assets/marketing/a1.jpg', import.meta.url));

const toBuffer = (res, done) => {
  const parts = [];
  res.on('data', (c) => parts.push(c)).on('end', () => done(null, Buffer.concat(parts)));
};

let s;
beforeAll(async () => {
  const tenantId = await createTenant({ businessName: 'Coast Builders' });
  const owner = await signedIn(app, request, { tenantId });
  const api = as(owner.token);
  const project = (await api.post('/projects', { name: '12 Banksia St, Nguyen', street: '12 Banksia St', suburb: 'Paddington', state: 'QLD', postcode: '4064', propertyType: 'house', startDate: '2026-01-10', targetEndDate: '2026-09-30' })).body.project;
  // A photo as if it was uploaded, straight into the database and the test storage
  const photo = async (projectId, { mime = 'image/jpeg', body = JPG, tenantId: owns = tenantId, userId = owner.userId } = {}) => {
    const id = randomUUID();
    const path = `tenants/${owns}/project/${projectId}/${id}.jpg`;
    await storage.upload(path, body, mime);
    await query(
      `INSERT INTO files (id, tenant_id, entity_type, entity_id, project_id, kind, storage_path, original_name, mime_type, size_bytes, status, uploaded_by)
       VALUES ($1, $2, 'project', $3, $3, 'photo', $4, 'x.jpg', $5, 1000, 'ready', $6)`, [id, owns, projectId, path, mime, userId]);
    return id;
  };
  const { email } = await createUser({ role: 'owner' });
  await query('UPDATE users SET is_platform_admin = true WHERE email = $1', [email]);
  const admin = as((await request(app).post(`${V1}/auth/admin/login`).send({ email, password: PASSWORD })).body.token);
  s = { tenantId, api, project, photo, admin, adminEmail: email, url: `/marketing/projects/${project.id}` };
});
afterAll(async () => {
  await query('UPDATE users SET is_platform_admin = false WHERE email = $1', [s.adminEmail]);
  await query(`DELETE FROM pdf_templates WHERE name <> 'Classic'`);
  await pool.end();
});

describe('Project brochures', () => {
  it('never offers the street or the project name as the title', async () => {
    const { brochure, project, missing } = (await s.api.get(s.url)).body;
    expect(brochure.title).toBe('New house in Paddington');
    expect(project).not.toHaveProperty('street');
    expect(missing).toHaveLength(3);
  });

  it('says what is missing, then makes the PDF', async () => {
    const photos = [await s.photo(s.project.id), await s.photo(s.project.id), await s.photo(s.project.id)];
    const webp = await s.photo(s.project.id, { mime: 'image/webp' });
    const body = { title: 'Banksia Family Home', story: 'A light home.', features: ['Oak floor', ''], photoIds: [photos[2], photos[0]], clientAgreed: false };
    expect((await s.api.put(s.url, { ...body, photoIds: [webp, photos[0]] })).body.error.fields.photoIds).toBe('Choose photos of this project');

    const saved = (await s.api.put(s.url, body)).body;
    expect(saved.brochure).toMatchObject({ photoIds: [photos[2], photos[0]], features: ['Oak floor'] });
    expect(saved.missing).toEqual(['Ask the client if you may show the project, then tick the box.']);
    expect((await s.api.get(`${s.url}/pdf`)).body.error.code).toBe('BROCHURE_NOT_READY');

    await s.api.put(s.url, { ...body, clientAgreed: true });
    expect((await s.api.get(`${s.url}/pdf`)).body.error.message).toBe('Check your business details first.');
    await s.api.put('/marketing/business', { phone: '07 5550 0142' });
    const pdf = await s.api.get(`${s.url}/pdf`).buffer(true).parse(toBuffer);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.body.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(2);

    // A deleted photo drops out by itself, and then there are too few
    await query('UPDATE files SET deleted_at = now() WHERE id = $1', [photos[0]]);
    expect((await s.api.get(s.url)).body.missing).toEqual(['Choose at least 2 photos.']);
  });

  it('gives a clear message when a photo is broken', async () => {
    const photoIds = [await s.photo(s.project.id), await s.photo(s.project.id, { body: Buffer.from('not a picture') })];
    await s.api.put(s.url, { title: 'Home', story: 'A home.', photoIds, clientAgreed: true });
    expect((await s.api.get(`${s.url}/pdf`)).body.error.code).toBe('BROCHURE_FAILED');
  });

  it('keeps the details of the business apart from the owner’s account', async () => {
    const fresh = as((await signedIn(app, request)).token);
    const first = (await fresh.get('/marketing')).body;
    expect(first.business.saved).toBe(false);
    expect(first.business.email).toContain('@buildora.test');
    const put = (body) => fresh.put('/marketing/business', body);
    const { business } = (await put({ phone: '07 5550 0142', email: '', website: 'https://www.coast.example/', about: 'We build.' })).body;
    expect(business).toMatchObject({ saved: true, phone: '07 5550 0142', email: null, website: 'www.coast.example', about: 'We build.' });
    expect(Object.keys((await put({ website: 'not a site' })).body.error.fields)).toContain('website');
    expect((await put({ website: 'www.coast.example' })).body.error.fields.phone).toBe('Enter a phone number or an email');
  });

  it('is only for the office, and only for its own projects', async () => {
    const supervisor = as((await signedIn(app, request, { tenantId: s.tenantId, role: 'supervisor' })).token);
    expect((await supervisor.get('/marketing')).status).toBe(403);
    const other = as((await signedIn(app, request)).token);
    expect((await other.get(s.url)).status).toBe(404);
    expect((await other.put(s.url, { title: 'Mine now' })).status).toBe(404);
  });
});

describe('Portfolio', () => {
  it('joins finished brochures into one PDF: a cover, a page per project and a last page', async () => {
    const fresh = await signedIn(app, request);
    const api = as(fresh.token);
    const ids = [];
    for (const name of ['One', 'Two', 'Three']) {
      const { id } = (await api.post('/projects', { name, suburb: 'Bardon', state: 'QLD', postcode: '4065', street: '1 A St', startDate: '2026-01-10', targetEndDate: '2026-09-30' })).body.project;
      const photoIds = [];
      for (let i = 0; i < 2; i += 1) photoIds.push(await s.photo(id, { tenantId: fresh.tenantId, userId: fresh.userId }));
      await api.put(`/marketing/projects/${id}`, { title: `House ${name}`, story: name === 'Three' ? '' : 'A home.', photoIds, clientAgreed: true });
      ids.push(id);
    }
    const ready = Object.fromEntries((await api.get('/marketing')).body.projects.map((p) => [p.title, p.ready]));
    expect(ready).toEqual({ 'House One': true, 'House Two': true, 'House Three': false });

    const make = (projectIds) => api.post('/marketing/portfolio/pdf', { projectIds });
    expect((await make([ids[0]])).body.error.fields.projectIds).toBe('Choose at least 2 projects');
    expect((await make([ids[0], ids[2]])).body.error.message).toContain('House Three');
    expect((await make([ids[0], s.project.id])).status).toBe(404); // a project of another business
    await api.put('/marketing/business', { phone: '07 5550 0142' });
    expect((await make(ids.slice(0, 2))).body.error.fields.about).toBeTruthy();
    await api.put('/marketing/business', { phone: '07 5550 0142', about: 'We build.' });
    const pdf = await make(ids.slice(0, 2)).buffer(true).parse(toBuffer);
    expect(pdf.body.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(4);
  });
});

describe('Business logo', () => {
  it('is uploaded by the owner, replaces the old one and comes with the sign-in', async () => {
    const owner = await signedIn(app, request);
    const api = as(owner.token);
    const upload = async (contentType = 'image/png') => {
      const { fileId, upload: { url } } = (await api.post('/me/logo', { fileName: 'logo.png', mimeType: 'image/png', sizeBytes: 900 })).body;
      await simulateBrowserUpload(url.replace('memory://upload/', ''), LOGO, contentType);
      return api.post(`/me/logo/${fileId}/confirm`);
    };
    expect((await api.post('/me/logo', { fileName: 'logo.webp', mimeType: 'image/webp', sizeBytes: 900 })).status).toBe(400);
    expect((await upload('text/html')).body.error.code).toBe('NOT_A_PICTURE');
    const first = (await upload()).body;
    const second = (await upload()).body;
    expect(second.logoId).not.toBe(first.logoId);
    const left = await query(`SELECT count(*)::int AS n FROM files WHERE tenant_id = $1 AND category = 'logo' AND status = 'ready' AND deleted_at IS NULL`, [owner.tenantId]);
    expect(left.rows[0].n).toBe(1);
    expect((await api.get('/auth/me')).body.user.tenant.logoId).toBe(second.logoId);
    expect((await api.get('/marketing')).body.business.logoUrl).toBeTruthy();

    const admin = as((await signedIn(app, request, { tenantId: owner.tenantId, role: 'office_admin' })).token);
    expect((await admin.post('/me/logo', {})).status).toBe(403);
    expect((await api.delete('/me/logo')).body).toEqual({ logoId: null, url: null });
  });
});

describe('PDF templates', () => {
  const colours = { main: '#1A2B4C', accent: '#FD7B5D', highlight: '#FBBB39', paper: '#FFFFFF' };
  const words = { about: 'The story', features: 'Details', contactTitle: 'Call us', contactText: 'We are happy to help.' };

  it('publishes a new template to every business, and keeps at least one', async () => {
    const add = (extra) => s.admin.post('/admin/pdf-templates', { kind: 'brochure', name: 'Night', colours, words, ...extra });
    expect((await add({ colours: { ...colours, main: '#FFEE88' } })).body.error.fields['colours.main']).toContain('darker');
    const { items } = (await add()).body;
    const night = items.find((t) => t.name === 'Night');
    expect((await add({ name: 'night' })).status).toBe(409);
    const offered = async () => (await s.api.get(s.url)).body.templates.map((t) => t.name);
    expect(await offered()).toEqual(['Classic']); // a draft stays with the platform
    await s.admin.post(`/admin/pdf-templates/${night.id}/publish`);
    expect(await offered()).toEqual(['Classic', 'Night']);
    await s.admin.post(`/admin/pdf-templates/${night.id}/unpublish`);
    const classic = items.find((t) => t.kind === 'brochure' && t.name === 'Classic');
    expect((await s.admin.post(`/admin/pdf-templates/${classic.id}/unpublish`)).body.error.code).toBe('LAST_TEMPLATE');
  });

  it('previews both kinds with sample data, for the Platform Admin only', async () => {
    const portfolio = { kind: 'portfolio', name: 'P', colours, words: { title: 'Work', about: 'About', list: 'Projects', contactTitle: 'Call us', contactText: 'We help.' } };
    for (const body of [{ kind: 'brochure', name: 'B1', colours, words }, { ...portfolio, name: 'P1' }]) {
      expect((await s.admin.post('/admin/pdf-templates/preview', body)).headers['content-type']).toBe('application/pdf');
    }
    expect((await s.api.get('/admin/pdf-templates')).status).toBe(403);
  });
});
