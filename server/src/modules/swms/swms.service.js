// SWMS library (I1). The office writes a draft and publishes it. A published revision never changes: a change is a new
// revision, and everyone has to sign that one again. Workers and supervisors sign the SWMS of their own projects.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { deleteReceipts, listReceipts, receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { storage } from '../../lib/storage.js';
import { expiryStatus } from '../profile/profile.service.js';

const TYPE = 'swms'; // the files of a revision
const isOffice = (auth) => ['owner', 'office_admin'].includes(auth.role);
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'swms', ...entry });

const REVISION = `
  SELECT r.id, r.swms_id AS "swmsId", r.number, r.status, r.title, r.steps, r.gear, r.change_note AS "changeNote", r.review_on AS "reviewOn",
         r.published_at AS "publishedAt", u.full_name AS "publishedBy"
    FROM swms_revisions r LEFT JOIN users u ON u.id = r.published_by`;
const withState = (r) => ({ ...r, state: r.status === 'current' ? expiryStatus(r.reviewOn) : null });

// Who has to sign: active workers and supervisors of the open projects where this SWMS is used
const SIGNERS = `
  SELECT DISTINCT u.id, u.full_name AS name
    FROM swms_projects sp
    JOIN projects p ON p.id = sp.project_id AND p.status <> 'closed'
    JOIN project_assignments pa ON pa.project_id = sp.project_id AND pa.tenant_id = sp.tenant_id AND pa.status = 'active' AND pa.role_on_project IN ('worker', 'supervisor')
    JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active'
    JOIN users u ON u.id = pa.user_id
   WHERE sp.swms_id = $1`;

export async function list(auth, { status, limit, offset }) {
  const { rows } = await query(
    `SELECT s.id, s.status, tc.name AS trade, coalesce(c.title, d.title) AS title, c.number, c.review_on AS "reviewOn", d.id IS NOT NULL AS "hasDraft"
       FROM swms s
       JOIN trade_categories tc ON tc.id = s.trade_category_id
       LEFT JOIN swms_revisions c ON c.swms_id = s.id AND c.status = 'current'
       LEFT JOIN swms_revisions d ON d.swms_id = s.id AND d.status = 'draft'
      WHERE s.tenant_id = $1 AND s.status = $2 ORDER BY tc.sort_order, tc.name, lower(coalesce(c.title, d.title)), s.id LIMIT $3 OFFSET $4`,
    [auth.tenantId, status, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map((s) => ({ ...s, state: s.number ? expiryStatus(s.reviewOn) : null })), hasMore: page.hasMore };
}

// $1 tenant, $2 user: SWMS in use on a project of this person
const MINE = `
  FROM swms s JOIN swms_revisions r ON r.swms_id = s.id AND r.status = 'current' JOIN trade_categories tc ON tc.id = s.trade_category_id
 WHERE s.tenant_id = $1 AND s.status = 'active' AND EXISTS (
   SELECT 1 FROM swms_projects sp JOIN projects p ON p.id = sp.project_id AND p.status <> 'closed'
     JOIN project_assignments pa ON pa.project_id = sp.project_id AND pa.user_id = $2 AND pa.status = 'active' AND pa.role_on_project IN ('worker', 'supervisor')
    WHERE sp.swms_id = s.id)`;

export async function mine(auth) {
  const { rows } = await query(
    `SELECT s.id, r.title, r.number, tc.name AS trade, (SELECT signed_at FROM swms_signatures g WHERE g.revision_id = r.id AND g.user_id = $2) AS "signedAt" ${MINE}
      ORDER BY 5 IS NOT NULL, lower(r.title), s.id LIMIT 200`, [auth.tenantId, auth.userId]);
  return { items: rows };
}

async function findOwn(db, auth, id, lock = '') {
  const { rows: [s] } = await db.query(
    `SELECT s.id, s.status, s.trade_category_id AS "tradeId", tc.name AS trade FROM swms s JOIN trade_categories tc ON tc.id = s.trade_category_id
      WHERE s.tenant_id = $1 AND s.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!s) throw errors.notFound('SWMS');
  return s;
}

// What a reader gets: the current revision only
async function readerView(row, access, tenantId, signedAt = null) {
  const { rows: [r] } = await query(`${REVISION} WHERE r.swms_id = $1 AND r.status = 'current'`, [row.id]);
  return { id: row.id, trade: row.trade, access, businessName: row.businessName ?? null, current: { ...withState(r), files: await receiptViews(tenantId, TYPE, r.id) }, signedAt };
}

export async function get(auth, id) {
  if (!isOffice(auth)) {
    const { rows: [row] } = await query(
      `SELECT s.id, tc.name AS trade, (SELECT signed_at FROM swms_signatures g WHERE g.revision_id = r.id AND g.user_id = $2) AS "signedAt" ${MINE} AND s.id = $3`, [auth.tenantId, auth.userId, id]);
    if (!row) throw errors.notFound('SWMS');
    return readerView(row, 'worker', auth.tenantId, row.signedAt);
  }
  // A subcontractor that shares its documents with us lets us read its SWMS too (H1)
  const { rows: [shared] } = await query(
    `SELECT s.id, s.tenant_id AS "tenantId", tc.name AS trade, t.business_name AS "businessName"
       FROM swms s JOIN trade_categories tc ON tc.id = s.trade_category_id JOIN tenants t ON t.id = s.tenant_id
       JOIN tenant_subcontractors ts ON ts.sub_tenant_id = s.tenant_id AND ts.main_tenant_id = $1 AND ts.docs_shared_at IS NOT NULL
      WHERE s.id = $2 AND s.status = 'active' AND EXISTS (SELECT 1 FROM swms_revisions r WHERE r.swms_id = s.id AND r.status = 'current')`, [auth.tenantId, id]);
  if (shared) return readerView(shared, 'shared', shared.tenantId);

  const s = await findOwn({ query }, auth, id);
  const [{ rows: revisions }, { rows: projects }, { rows: people }] = await Promise.all([
    query(`${REVISION} WHERE r.swms_id = $1 ORDER BY r.number DESC`, [id]),
    query(`SELECT p.id, p.name, sp.swms_id IS NOT NULL AS used FROM projects p LEFT JOIN swms_projects sp ON sp.project_id = p.id AND sp.swms_id = $2
            WHERE p.tenant_id = $1 AND (p.status <> 'closed' OR sp.swms_id IS NOT NULL) ORDER BY lower(p.name), p.id`, [auth.tenantId, id]),
    query(`SELECT n.id, n.name, g.signed_at AS "signedAt" FROM (${SIGNERS}) n
             LEFT JOIN swms_revisions r ON r.swms_id = $1 AND r.status = 'current'
             LEFT JOIN swms_signatures g ON g.revision_id = r.id AND g.user_id = n.id ORDER BY g.signed_at IS NOT NULL, lower(n.name), n.id`, [id]),
  ]);
  const open = async (r) => (r ? { ...withState(r), files: await receiptViews(auth.tenantId, TYPE, r.id) } : null);
  const [current, draft] = await Promise.all(['current', 'draft'].map((status) => open(revisions.find((r) => r.status === status))));
  return {
    ...s, access: 'office', current, draft, projects, people,
    revisions: revisions.filter((r) => r.status !== 'draft').map(({ id: rid, number, status, changeNote, publishedAt, publishedBy }) => ({ id: rid, number, status, changeNote, publishedAt, publishedBy })),
  };
}

// One published revision with the people who signed it, as a record
export async function getRevision(auth, revisionId) {
  const { rows: [r] } = await query(`${REVISION} WHERE r.tenant_id = $1 AND r.id = $2 AND r.status <> 'draft'`, [auth.tenantId, revisionId]);
  if (!r) throw errors.notFound('Revision');
  const { rows: signatures } = await query('SELECT user_id AS id, signed_name AS name, signed_at AS "signedAt" FROM swms_signatures WHERE revision_id = $1 ORDER BY signed_at, user_id', [revisionId]);
  return { ...withState(r), files: await receiptViews(auth.tenantId, TYPE, r.id), signatures };
}

const mustBeActive = (s) => { if (s.status !== 'active') throw businessRule('SWMS_ARCHIVED', 'This SWMS is archived. Restore it first.'); };
function checkReview(input) {
  const today = todayLocal();
  if (input.reviewOn <= today || input.reviewOn > addDays(today, 3 * 365)) throw errors.validation({ reviewOn: 'Choose a day after today, within 3 years' });
}
const values = (d) => [d.title, JSON.stringify(d.steps), d.gear, d.changeNote, d.reviewOn];

export async function create(auth, input) {
  checkReview(input);
  const id = await withTransaction(async (db) => {
    const { rowCount } = await db.query(`SELECT 1 FROM trade_categories WHERE id = $1 AND status = 'active'`, [input.tradeId]);
    if (!rowCount) throw errors.validation({ tradeId: 'Choose a trade from the list' });
    const { rows: [s] } = await db.query('INSERT INTO swms (tenant_id, trade_category_id, created_by) VALUES ($1, $2, $3) RETURNING id', [auth.tenantId, input.tradeId, auth.userId]);
    await db.query('INSERT INTO swms_revisions (tenant_id, swms_id, number, title, steps, gear, change_note, review_on) VALUES ($1, $2, 1, $3, $4, $5, $6, $7)', [auth.tenantId, s.id, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: s.id, summary: `Started SWMS ${input.title}` });
    return s.id;
  });
  return get(auth, id);
}

// Saves the draft. When there is none, this starts the next revision.
export async function saveDraft(auth, id, input) {
  checkReview(input);
  await withTransaction(async (db) => {
    mustBeActive(await findOwn(db, auth, id, 'FOR UPDATE OF s'));
    const { rowCount } = await db.query(
      `UPDATE swms_revisions SET title = $2, steps = $3, gear = $4, change_note = $5, review_on = $6 WHERE swms_id = $1 AND status = 'draft'`, [id, ...values(input)]);
    if (!rowCount) {
      await db.query(
        `INSERT INTO swms_revisions (tenant_id, swms_id, number, title, steps, gear, change_note, review_on)
         SELECT $1, $2, max(number) + 1, $3, $4, $5, $6, $7 FROM swms_revisions WHERE swms_id = $2`, [auth.tenantId, id, ...values(input)]);
    }
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the draft of SWMS ${input.title}` });
  });
  return get(auth, id);
}

async function tellSigners(db, auth, id, title) {
  const { rows } = await db.query(
    `SELECT n.id FROM (${SIGNERS}) n WHERE NOT EXISTS (
       SELECT 1 FROM swms_signatures g JOIN swms_revisions r ON r.id = g.revision_id AND r.status = 'current' WHERE r.swms_id = $1 AND g.user_id = n.id)`, [id]);
  await notify(db, { tenantId: auth.tenantId, userIds: rows.map((r) => r.id), kind: 'safety', title: 'Read and sign a SWMS', body: title, link: `/swms/${id}` });
}

export async function publish(auth, id, revisionId) {
  await withTransaction(async (db) => {
    mustBeActive(await findOwn(db, auth, id, 'FOR UPDATE OF s'));
    const { rows: [d] } = await db.query(`${REVISION} WHERE r.swms_id = $1 AND r.id = $2 AND r.status = 'draft'`, [id, revisionId]);
    if (!d) throw conflict('SWMS_CHANGED', 'This draft has changed in the meantime. Refresh the page.');
    checkReview(d);
    if (!d.steps.length && !(await listReceipts(db, auth.tenantId, TYPE, d.id)).length) throw businessRule('SWMS_EMPTY', 'Add at least one step or a file first.');
    if (d.number > 1 && !d.changeNote) throw businessRule('CHANGE_NOTE_MISSING', 'Write what is new in this revision first.');
    await db.query(`UPDATE swms_revisions SET status = 'old' WHERE swms_id = $1 AND status = 'current'`, [id]);
    await db.query(`UPDATE swms_revisions SET status = 'current', published_at = now(), published_by = $2 WHERE id = $1`, [d.id, auth.userId]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Published SWMS ${d.title}, revision ${d.number}`, after: { title: d.title, revision: d.number, reviewOn: d.reviewOn, changeNote: d.changeNote } });
    await tellSigners(db, auth, id, d.title);
  });
  return get(auth, id);
}

// Throws the draft away. The first draft takes the whole SWMS with it, because nothing was ever published.
export async function discardDraft(auth, id) {
  const { paths, gone } = await withTransaction(async (db) => {
    await findOwn(db, auth, id, 'FOR UPDATE OF s');
    const { rows: [d] } = await db.query(`SELECT id, number, title FROM swms_revisions WHERE swms_id = $1 AND status = 'draft'`, [id]);
    if (!d) throw conflict('SWMS_CHANGED', 'There is no draft any more. Refresh the page.');
    const files = await deleteReceipts(db, auth.tenantId, TYPE, d.id);
    if (d.number === 1) await db.query('DELETE FROM swms WHERE id = $1', [id]);
    else await db.query('DELETE FROM swms_revisions WHERE id = $1', [d.id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted the draft of SWMS ${d.title}` });
    return { paths: files, gone: d.number === 1 };
  });
  if (paths.length) await storage.remove(paths);
  return gone ? null : get(auth, id);
}

export async function setProjects(auth, id, projectIds) {
  await withTransaction(async (db) => {
    mustBeActive(await findOwn(db, auth, id, 'FOR UPDATE OF s'));
    const { rows: known } = await db.query('SELECT id, name FROM projects WHERE tenant_id = $1 AND id = ANY($2::uuid[])', [auth.tenantId, projectIds]);
    if (known.length !== projectIds.length) throw errors.validation({ projectIds: 'Choose projects from the list' });
    await db.query('DELETE FROM swms_projects WHERE swms_id = $1 AND project_id <> ALL($2::uuid[])', [id, projectIds]);
    const { rowCount: added } = await db.query('INSERT INTO swms_projects (tenant_id, swms_id, project_id) SELECT $1, $2, unnest($3::uuid[]) ON CONFLICT DO NOTHING', [auth.tenantId, id, projectIds]);
    const { rows: [r] } = await db.query(`SELECT title, status FROM swms_revisions WHERE swms_id = $1 AND status <> 'old' ORDER BY status = 'current' DESC LIMIT 1`, [id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the projects of SWMS ${r.title}`, after: { projects: known.map((p) => p.name) } });
    if (added && r.status === 'current') await tellSigners(db, auth, id, r.title);
  });
  return get(auth, id);
}

export async function setStatus(auth, id, status) {
  await withTransaction(async (db) => {
    const s = await findOwn(db, auth, id, 'FOR UPDATE OF s');
    if (s.status === status) return;
    await db.query('UPDATE swms SET status = $2 WHERE id = $1', [id, status]);
    const { rows: [r] } = await db.query('SELECT title FROM swms_revisions WHERE swms_id = $1 ORDER BY number DESC LIMIT 1', [id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `${status === 'archived' ? 'Archived' : 'Restored'} SWMS ${r.title}`, before: { status: s.status }, after: { status } });
  });
  return get(auth, id);
}

// revisionId is the one on the screen: nobody signs a text they did not see
export async function sign(auth, id, revisionId) {
  await withTransaction(async (db) => {
    const { rows: [r] } = await db.query(`SELECT r.id, r.title, r.number ${MINE} AND s.id = $3 FOR SHARE OF r`, [auth.tenantId, auth.userId, id]);
    if (!r) throw errors.notFound('SWMS');
    if (r.id !== revisionId) throw conflict('SWMS_CHANGED', 'There is a newer revision. Refresh the page and read that one.');
    const { rowCount } = await db.query(
      `INSERT INTO swms_signatures (revision_id, user_id, signed_name) SELECT $1, id, full_name FROM users WHERE id = $2 ON CONFLICT DO NOTHING`, [r.id, auth.userId]);
    if (rowCount) await audit(db, auth, { action: 'update', entityId: id, summary: `Signed SWMS ${r.title}, revision ${r.number}` });
  });
  return get(auth, id);
}

// Files belong to a draft revision. After publishing they are fixed, like the text.
async function lockDraft(db, auth, revisionId) {
  const { rows: [r] } = await db.query('SELECT swms_id AS "swmsId", status FROM swms_revisions WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, revisionId]);
  if (!r) throw errors.notFound('Revision');
  if (r.status !== 'draft') throw businessRule('SWMS_PUBLISHED', 'This revision is published, so it cannot change. Make a new revision.');
}
const afterFile = async (auth, revisionId) => {
  const { rows: [r] } = await query('SELECT swms_id AS id FROM swms_revisions WHERE tenant_id = $1 AND id = $2', [auth.tenantId, revisionId]);
  return get(auth, r.id);
};
export const files = receiptsFor({ entityType: TYPE, lockDraft, get: afterFile, audit, noun: 'file', shared: true });
