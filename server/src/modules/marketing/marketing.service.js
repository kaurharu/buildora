// Project brochures (J1). What is printed is written for the public: the project's own name and street are never used.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { storage } from '../../lib/storage.js';
import { daysBetween } from '../../lib/dates.js';
import { abnText } from '../../lib/pdf.js';
import * as templates from './templates.service.js';
import { get as getLogo, logoOf } from '../profile/logo.service.js';
import { brochurePdf, portfolioPdf } from './marketingPdf.js';

const TYPES = { house: 'New house', townhouse_duplex: 'Townhouse or duplex', apartment: 'Apartments', extension_renovation: 'Extension or renovation', commercial: 'Commercial building' };
export const MIN_PHOTOS = 2;
// The PDF library cannot read WebP and HEIC
const PHOTOS = `f.entity_type = 'project' AND f.kind = 'photo' AND f.status = 'ready' AND f.deleted_at IS NULL AND f.mime_type IN ('image/jpeg', 'image/png')`;

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'brochure', ...entry });

// Until the business saves its own details, it sees what Buildora already knows
export async function getProfile(auth) {
  const { rows: [r] } = await query(
    `SELECT t.business_name, t.abn, t.suburb, rtrim(t.state) AS state, m.tenant_id IS NOT NULL AS saved, m.phone, m.email::text, m.website, m.area, m.licence, m.about, o.phone AS owner_phone, o.email::text AS owner_email,
            (SELECT l.number FROM user_licences l WHERE l.tenant_id = t.id AND l.type ILIKE '%licence%' AND l.number IS NOT NULL ORDER BY l.created_at DESC LIMIT 1) AS known_licence
       FROM tenants t
       LEFT JOIN marketing_profiles m ON m.tenant_id = t.id
       LEFT JOIN LATERAL (SELECT u.phone, u.email FROM memberships ms JOIN users u ON u.id = ms.user_id
                           WHERE ms.tenant_id = t.id AND ms.role = 'owner' AND ms.status = 'active' ORDER BY ms.created_at LIMIT 1) o ON true
      WHERE t.id = $1`, [auth.tenantId]);
  const details = r.saved
    ? { phone: r.phone, email: r.email, website: r.website, area: r.area, licence: r.licence, about: r.about }
    : { phone: r.owner_phone, email: r.owner_email, website: null, area: [r.suburb, r.state].filter(Boolean).join(', ') || null, licence: r.known_licence, about: null };
  return { name: r.business_name, abn: r.abn, saved: r.saved, ...details, logoUrl: (await getLogo(auth)).url };
}

export async function saveProfile(auth, input) {
  await withTransaction(async (db) => {
    const { rows: [before] } = await db.query('SELECT phone, email::text, website, area, licence, about FROM marketing_profiles WHERE tenant_id = $1 FOR UPDATE', [auth.tenantId]);
    // Checked before every new PDF, and most times nothing changed
    if (before && Object.keys(before).every((k) => before[k] === input[k])) return;
    await db.query(
      `INSERT INTO marketing_profiles (tenant_id, phone, email, website, area, licence, about) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id) DO UPDATE SET phone = excluded.phone, email = excluded.email, website = excluded.website, area = excluded.area, licence = excluded.licence, about = excluded.about`,
      [auth.tenantId, input.phone, input.email, input.website, input.area, input.licence, input.about]);
    await audit(db, auth, { action: before ? 'update' : 'create', entityId: auth.tenantId, summary: 'Changed the business details for brochures', before, after: input });
  });
  return { business: await getProfile(auth) };
}

export async function overview(auth) {
  const [business, portfolioTemplates, { rows }] = await Promise.all([
    getProfile(auth),
    templates.published('portfolio'),
    query(
      `SELECT p.id, p.name, p.suburb, rtrim(p.state) AS state, p.status, b.title, b.project_id IS NOT NULL AS started,
              -- The same three rules as missing() below
              coalesce(b.client_agreed AND b.story IS NOT NULL AND (SELECT count(*) FROM files f WHERE f.tenant_id = p.tenant_id AND f.project_id = p.id AND f.id = ANY (b.photo_ids) AND ${PHOTOS}) >= ${MIN_PHOTOS}, false) AS ready
         FROM projects p LEFT JOIN project_brochures b ON b.tenant_id = p.tenant_id AND b.project_id = p.id
        WHERE p.tenant_id = $1 ORDER BY (p.completed_at IS NULL), p.completed_at DESC, p.created_at DESC LIMIT 500`, [auth.tenantId]),
  ]);
  return { business, projects: rows, portfolioTemplates: portfolioTemplates.map((t) => ({ id: t.id, name: t.name })) };
}

const SELECT = `
  SELECT p.id, p.name, p.suburb, rtrim(p.state) AS state, p.status, p.property_type, p.start_date, p.land_area_m2, p.floor_area_m2, p.storeys, p.bedrooms, p.bathrooms, p.car_spaces,
         CASE WHEN p.status IN ('completed', 'closed') THEN (p.completed_at AT TIME ZONE '${env.timeZone}')::date END AS completed_on,
         b.project_id IS NOT NULL AS saved, b.title, b.story, b.features, b.photo_ids, b.template_id, b.client_agreed
    FROM projects p LEFT JOIN project_brochures b ON b.tenant_id = p.tenant_id AND b.project_id = p.id
   WHERE p.tenant_id = $1 AND p.id = $2`;

const number = (v) => Number(v).toLocaleString('en-AU');
function facts(p) {
  const months = p.completed_on && Math.max(1, Math.round(daysBetween(p.start_date, p.completed_on) / 30.4));
  return [
    ['Type', TYPES[p.property_type]],
    ['Floor area', p.floor_area_m2 && `${number(p.floor_area_m2)} m²`],
    ['Land', p.land_area_m2 && `${number(p.land_area_m2)} m²`],
    ['Bedrooms', p.bedrooms || null],
    ['Bathrooms', p.bathrooms || null],
    ['Build time', months && `${months} ${months === 1 ? 'month' : 'months'}`],
    ['Storeys', p.storeys],
    ['Car spaces', p.car_spaces || null],
  ].filter(([, value]) => value).map(([label, value]) => [label, String(value)]);
}

// A first title without the project's name, because that is often the street address
const firstTitle = (p) => [TYPES[p.property_type] ?? 'Building project', p.suburb].filter(Boolean).join(' in ').slice(0, 60);

async function load(auth, id) {
  const { rows: [p] } = await query(SELECT, [auth.tenantId, id]);
  if (!p) throw errors.notFound('Project');
  const { rows: photos } = await query(
    `SELECT f.id, f.caption, f.storage_path FROM files f WHERE f.tenant_id = $1 AND f.project_id = $2 AND ${PHOTOS} ORDER BY f.created_at DESC LIMIT 300`, [auth.tenantId, id]);
  const known = new Map(photos.map((f) => [f.id, f]));
  let features = p.features;
  if (!p.saved) {
    const { rows } = await query('SELECT description FROM project_spec_items WHERE tenant_id = $1 AND project_id = $2 ORDER BY side DESC, sort_order LIMIT 6', [auth.tenantId, id]);
    features = rows.map((r) => r.description.slice(0, 80));
  }
  const brochure = {
    title: p.title ?? firstTitle(p), story: p.story, features, templateId: p.template_id, clientAgreed: p.client_agreed ?? false,
    photoIds: (p.photo_ids ?? []).filter((photoId) => known.has(photoId)), // a deleted photo drops out by itself
  };
  return { p, photos, known, brochure };
}

// Everything that still stops this project from being printed, in words
function missing(brochure) {
  return [
    !brochure.story && 'Write a few sentences about the project.',
    brochure.photoIds.length < MIN_PHOTOS && `Choose at least ${MIN_PHOTOS} photos.`,
    !brochure.clientAgreed && 'Ask the client if you may show the project, then tick the box.',
  ].filter(Boolean);
}

export async function get(auth, id) {
  const [{ p, photos, brochure }, business, list] = await Promise.all([load(auth, id), getProfile(auth), templates.published('brochure')]);
  let urls = new Map();
  try {
    urls = await storage.signedUrls(photos.map((f) => f.storage_path));
  } catch (err) {
    console.error(`Brochure photos: ${err.message}`);
  }
  return {
    project: { id: p.id, name: p.name, suburb: p.suburb, state: p.state },
    brochure, facts: facts(p).slice(0, 6),
    photos: photos.map((f) => ({ id: f.id, caption: f.caption, url: urls.get(f.storage_path) ?? null })),
    templates: list.map((t) => ({ id: t.id, name: t.name })),
    saved: p.saved,
    missing: missing(brochure),
    business,
  };
}

export async function save(auth, id, input) {
  const { p, known, brochure } = await load(auth, id);
  if (input.photoIds.some((photoId) => !known.has(photoId))) throw errors.validation({ photoIds: 'Choose photos of this project' });
  if (input.templateId && input.templateId !== brochure.templateId && !(await templates.published('brochure')).some((t) => t.id === input.templateId)) {
    throw errors.validation({ templateId: 'Choose a template from the list' });
  }
  await withTransaction(async (db) => {
    await db.query(
      `INSERT INTO project_brochures (project_id, tenant_id, title, story, features, photo_ids, template_id, client_agreed, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (project_id) DO UPDATE SET title = excluded.title, story = excluded.story, features = excluded.features, photo_ids = excluded.photo_ids,
         template_id = excluded.template_id, client_agreed = excluded.client_agreed, updated_by = excluded.updated_by`,
      [id, auth.tenantId, input.title, input.story, input.features, input.photoIds, input.templateId, input.clientAgreed, auth.userId]);
    await audit(db, auth, { action: p.saved ? 'update' : 'create', entityId: id, summary: `Changed the brochure of ${p.name}`, before: p.saved ? brochure : null, after: input });
  });
  return get(auth, id);
}

async function forPdf(auth, business) {
  const logo = await logoOf(auth.tenantId);
  return { ...business, address: business.area, abn: abnText(business.abn)?.replace('ABN ', ''), logo: logo && await storage.download(logo.path) };
}

async function printable({ p, known, brochure }) {
  return {
    name: brochure.title, suburb: p.suburb, state: p.state, story: brochure.story, features: brochure.features, facts: facts(p),
    type: TYPES[p.property_type], finished: p.completed_on?.slice(0, 4),
    photos: await Promise.all(brochure.photoIds.map((photoId) => storage.download(known.get(photoId).storage_path))),
  };
}

// Broken pictures are the one thing that can still go wrong here
async function draw(name, make) {
  try {
    return await make();
  } catch (err) {
    console.error(`${name}: ${err.message}`);
    throw businessRule('BROCHURE_FAILED', 'One of the photos or the logo could not be read. Try again, or choose another picture.');
  }
}

export async function pdf(auth, id) {
  const [loaded, business] = await Promise.all([load(auth, id), getProfile(auth)]);
  const todo = missing(loaded.brochure);
  if (todo.length) throw businessRule('BROCHURE_NOT_READY', todo[0]);
  if (!business.saved) throw businessRule('BROCHURE_NOT_READY', 'Check your business details first.');
  const template = await templates.pick('brochure', loaded.brochure.templateId);
  return draw(`Brochure ${id}`, async () => brochurePdf({ business: await forPdf(auth, business), project: await printable(loaded), template }));
}

// The portfolio (J2) prints the brochures as they are now, so a story is written once and corrected in one place
export async function portfolio(auth, { projectIds, templateId }) {
  const [business, template, ...loaded] = await Promise.all([getProfile(auth), templates.pick('portfolio', templateId), ...projectIds.map((id) => load(auth, id))]);
  const unready = loaded.find((l) => missing(l.brochure).length);
  if (unready) throw businessRule('BROCHURE_NOT_READY', `Finish the brochure “${unready.brochure.title}” first: ${missing(unready.brochure)[0]}`);
  if (!business.saved) throw businessRule('BROCHURE_NOT_READY', 'Check your business details first.');
  if (!business.about) throw errors.validation({ about: 'Write a few sentences about your business for the last page' });
  return draw('Portfolio', async () => portfolioPdf({ business: await forPdf(auth, business), projects: await Promise.all(loaded.map(printable)), template }));
}
