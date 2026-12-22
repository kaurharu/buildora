// Variations (1.13, D1, D3): a change is requested with photos, then the builder answers with its cost and extra days
import { withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays } from '../../lib/dates.js';
import { gstRateFor } from '../../lib/gst.js';
import { notify, projectClientIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { adminIds } from '../orders/orders.repository.js';
import { findProject } from '../projects/projects.repository.js';
import { isGstRegistered } from '../quotes/quotes.repository.js';
import * as repo from './variations.repository.js';

export const STATUSES = ['requested', 'priced', 'approved', 'rejected', 'declined'];
export const OPEN = ['requested', 'priced']; // no answer yet
export const variationNumberText = (n) => `V-${String(n).padStart(4, '0')}`;

export const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
export const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'variation', ...entry });

// Your cost, markup and cost code are added only for the business: a client must never receive them
function view(auth, r, photos) {
  return {
    id: r.id,
    number: variationNumberText(r.variation_number),
    status: r.status,
    projectId: r.project_id,
    projectName: r.project_name,
    title: r.title,
    description: r.description,
    createdAt: r.created_at,
    createdByName: r.created_by_name,
    fromClient: Boolean(r.from_client),
    businessName: r.business_name,
    canChange: r.project_status !== 'closed',
    pricedAt: r.priced_at,
    price: r.price_amount, // without GST
    gstRate: r.gst_rate,
    gst: r.gst,
    total: r.total,
    extraDays: r.extra_days,
    endDate: r.target_end_date,
    newEndDate: r.new_end_date ?? (r.priced_at ? addDays(r.target_end_date, r.extra_days) : null),
    reply: r.reply,
    decidedAt: r.decided_at,
    decidedByName: r.decided_by_name,
    decisionReason: r.decision_reason,
    ...(auth.role !== 'client' && {
      costAmount: r.cost_amount, markupPct: r.markup_pct, costCodeId: r.cost_code_id, costCode: r.cost_code_id ? `${r.code} ${r.code_name}` : null,
    }),
    ...(photos && { photos }),
  };
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listVariations(auth, filters), filters.limit);
  return { items: rows.map((r) => view(auth, r)), hasMore };
}

export async function get(auth, id) {
  const variation = await repo.findVariation(auth, id);
  if (!variation) throw errors.notFound('Variation');
  const photos = await repo.listPhotos(auth.tenantId, id);
  const urls = await storage.signedUrls(photos.map((p) => p.storage_path));
  return view(auth, variation, photos.map((p) => ({ id: p.id, name: p.original_name, url: urls.get(p.storage_path) ?? null })));
}

export function checkOpen(projectStatus) {
  if (projectStatus === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
}

// A client asks for a change, or the builder records one they found on site
export async function create(auth, input) {
  const project = await findProject(auth, input.projectId);
  if (!project) throw errors.validation({ projectId: 'Choose a project from your list' });
  checkOpen(project.status);
  const id = await withTransaction(async (db) => {
    const number = await repo.nextNumber(db, auth.tenantId);
    const newId = await repo.insertVariation(db, auth, number, input);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Requested variation ${variationNumberText(number)} on ${project.name}`, after: { title: input.title, description: input.description } });
    if (auth.role === 'client') {
      await notify(db, { tenantId: auth.tenantId, userIds: await adminIds(db, auth.tenantId), kind: 'variation', link: `/variations/${newId}`,
        title: `Change requested on ${project.name}`, body: `${variationNumberText(number)} · ${input.title}` });
    }
    return newId;
  });
  return get(auth, id);
}

// The client sees the price and the extra days from this moment. The builder may correct them until there is an answer.
export async function setPrice(auth, id, input) {
  const gstRate = gstRateFor(await isGstRegistered(auth.tenantId));
  await withTransaction(async (db) => {
    const before = await repo.lockVariation(db, auth, id);
    if (!before) throw errors.notFound('Variation');
    checkOpen(before.project_status);
    if (!OPEN.includes(before.status)) throw businessRule('VARIATION_DECIDED', 'This variation already has an answer, so its price can no longer change.');
    if (input.costCodeId && input.costCodeId !== before.cost_code_id && !(await repo.isUsableCode(db, auth.tenantId, input.costCodeId))) {
      throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
    }
    await repo.setPrice(db, auth.tenantId, id, input, gstRate);
    const after = await repo.findVariation(auth, id, db);
    const number = variationNumberText(after.variation_number);
    const facts = (r) => ({ cost: r.cost_amount, markupPct: r.markup_pct, total: r.total, extraDays: r.extra_days });
    await audit(db, auth, { action: 'update', entityId: id, summary: `${before.priced_at ? 'Changed the price of' : 'Priced'} variation ${number}`, before: facts(before), after: facts(after) });
    await notify(db, { tenantId: auth.tenantId, userIds: await projectClientIds(db, auth.tenantId, after.project_id), kind: 'variation', link: `/variations/${id}`,
      title: `Price for your change on ${after.project_name}`,
      body: `${after.title} · ${AUD.format(after.total)}, ${after.extra_days} extra ${after.extra_days === 1 ? 'day' : 'days'}` });
  });
  return get(auth, id);
}
