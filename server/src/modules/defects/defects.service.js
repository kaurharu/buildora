// Defects (H7). The office and the project's supervisor report one and check the repair. The one who has to put it
// right is a subcontractor with an accepted job on the project, or the own team.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findProject } from '../projects/projects.repository.js';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'defect', ...entry });
const isOffice = (auth) => ['owner', 'office_admin'].includes(auth.role);
const GROUPS = { open: ['open', 'fixed'], closed: ['closed'] };

const SELECT = `
  SELECT d.id, d.tenant_id AS "mainId", d.sub_tenant_id AS "subId", d.work_package_id AS "jobId", d.project_id AS "projectId", d.title, d.place, d.details,
         d.due_on AS "dueOn", d.status, d.created_by AS "createdBy", d.created_at AS "createdAt", d.assigned_at AS "assignedAt",
         p.name AS "projectName", p.status AS "projectStatus", concat_ws(', ', p.street, p.suburb, rtrim(p.state), p.postcode) AS address,
         tc.name AS trade, s.business_name AS "subName", m.business_name AS "mainName", u.full_name AS "reportedBy"
    FROM defects d
    JOIN projects p ON p.tenant_id = d.tenant_id AND p.id = d.project_id
    JOIN tenants m ON m.id = d.tenant_id
    JOIN users u ON u.id = d.created_by
    LEFT JOIN work_packages w ON w.id = d.work_package_id
    LEFT JOIN trade_categories tc ON tc.id = w.trade_category_id
    LEFT JOIN tenants s ON s.id = d.sub_tenant_id`;

// Open to the business that runs the project, and to the office of the subcontractor that has to fix it
async function find(db, auth, id, lock = '') {
  const { rows: [d] } = await db.query(`${SELECT} WHERE (d.tenant_id = $1 OR d.sub_tenant_id = $1) AND d.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!d) throw errors.notFound('Defect');
  d.isMain = d.mainId === auth.tenantId;
  // A supervisor sees only the projects they are assigned to
  if (!isOffice(auth) && !(d.isMain && (await findProject(auth, d.projectId)))) throw errors.notFound('Defect');
  return d;
}

function view(auth, d) {
  const isMain = d.mainId === auth.tenantId;
  const live = d.projectStatus !== 'closed';
  return {
    id: d.id, title: d.title, place: d.place, details: d.details, dueOn: d.dueOn, status: d.status, createdAt: d.createdAt, reportedBy: d.reportedBy,
    overdue: d.status === 'open' && Boolean(d.dueOn) && d.dueOn < todayLocal(),
    projectId: isMain ? d.projectId : null, projectName: d.projectName, address: d.address || null,
    jobId: d.jobId, trade: d.trade, subName: d.subName, mainName: d.mainName, isMain,
    canCheck: isMain && live,
    canFix: live && d.status === 'open' && (d.subId ? d.subId === auth.tenantId : isMain),
  };
}

export async function listForProject(auth, projectId, { group, limit, offset }) {
  const project = await findProject(auth, projectId);
  if (!project) throw errors.notFound('Project');
  const { rows } = await query(
    `${SELECT} WHERE d.tenant_id = $1 AND d.project_id = $2 AND d.status = ANY($3)
      ORDER BY (d.status = 'fixed') DESC, d.due_on NULLS LAST, d.created_at DESC, d.id LIMIT $4 OFFSET $5`,
    [auth.tenantId, projectId, Object.hasOwn(GROUPS, group) ? GROUPS[group] : GROUPS.open, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map((d) => view(auth, d)), hasMore: page.hasMore };
}

// The defects of one subcontractor's job, for both businesses
export async function listForJob(auth, jobId) {
  const { rows } = await query(
    `${SELECT} WHERE (d.tenant_id = $1 OR d.sub_tenant_id = $1) AND d.work_package_id = $2 ORDER BY (d.status = 'closed'), d.created_at DESC, d.id LIMIT 200`, [auth.tenantId, jobId]);
  return { items: rows.map((d) => view(auth, d)) };
}

export async function get(auth, id) {
  const d = await find({ query }, auth, id);
  const [photos, fixPhotos, { rows: events }] = await Promise.all([
    receiptViews(d.mainId, 'defect', id),
    receiptViews(d.subId ?? d.mainId, 'defect_fix', id), // of the one who has to fix it now
    query(
      `SELECT e.id, e.kind, e.note, e.created_at AS at, u.full_name AS by FROM defect_events e JOIN users u ON u.id = e.user_id
        WHERE e.defect_id = $1 AND ($2 OR e.created_at >= $3) ORDER BY e.id`, [id, d.isMain, d.assignedAt]),
  ]);
  return { ...view(auth, d), photos, fixPhotos, events };
}

const addEvent = (db, auth, id, kind, note = null) =>
  db.query('INSERT INTO defect_events (defect_id, kind, note, user_id) VALUES ($1, $2, $3, $4)', [id, kind, note, auth.userId]);

// The people of the main contractor who follow this defect: the office, the project's supervisors and the one who reported it
async function mainPeople(db, d) {
  const { rows } = await db.query(
    `SELECT user_id FROM project_assignments WHERE tenant_id = $1 AND project_id = $2 AND role_on_project = 'supervisor' AND status = 'active'`, [d.mainId, d.projectId]);
  return [...(await officeIds(db, d.mainId, 'projects', 'subcontractors')), ...rows.map((r) => r.user_id), d.createdBy];
}
const tellMain = async (db, auth, d, title, body) =>
  notify(db, { tenantId: d.mainId, userIds: await mainPeople(db, d), exceptUserId: auth.userId, kind: 'defect', title, body, link: `/defects/${d.id}` });
const tellSub = async (db, d, title, body, link = `/defects/${d.id}`) =>
  notify(db, { tenantId: d.subId, userIds: await officeIds(db, d.subId, 'jobs-for-others'), kind: 'defect', title, body, link });
const tellAssigned = (db, auth, d) => (d.subId
  ? tellSub(db, d, `${d.mainName} reported a defect`, `${d.title} · ${d.projectName}`)
  : tellMain(db, auth, d, 'New defect for your own team', `${d.title} · ${d.projectName}`));

// Which subcontractor does this job: only one that accepted it, on the same project
async function subOf(db, auth, projectId, jobId) {
  if (!jobId) return null;
  const { rows: [w] } = await db.query(
    `SELECT sub_tenant_id AS id FROM work_packages WHERE tenant_id = $1 AND project_id = $2 AND id = $3 AND status IN ('accepted', 'working', 'complete') FOR SHARE`,
    [auth.tenantId, projectId, jobId]);
  if (!w) throw errors.validation({ workPackageId: 'Choose a subcontractor who accepted a job on this project' });
  return w.id;
}
const mustBeLive = (d) => { if (d.projectStatus === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.'); };
const facts = (d) => ({ title: d.title, place: d.place, details: d.details, dueOn: d.dueOn, status: d.status, subcontractor: d.subName });

export async function create(auth, projectId, input) {
  const project = await findProject(auth, projectId);
  if (!project) throw errors.notFound('Project');
  const id = await withTransaction(async (db) => {
    mustBeLive({ projectStatus: project.status });
    const subId = await subOf(db, auth, projectId, input.workPackageId);
    const { rows: [{ id: newId }] } = await db.query(
      `INSERT INTO defects (tenant_id, project_id, work_package_id, sub_tenant_id, title, place, details, due_on, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [auth.tenantId, projectId, input.workPackageId, subId, input.title, input.place, input.details, input.dueOn, auth.userId]);
    await addEvent(db, auth, newId, 'reported');
    const d = await find(db, auth, newId);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Reported a defect on ${d.projectName}: ${d.title}`, after: facts(d) });
    await tellAssigned(db, auth, d);
    return newId;
  });
  return get(auth, id);
}

// Locks a defect for the business that runs the project
async function lockMain(db, auth, id) {
  const d = await find(db, auth, id, 'FOR UPDATE OF d');
  if (!d.isMain) throw errors.notFound('Defect');
  mustBeLive(d);
  return d;
}
const mustBeOpen = (d) => { if (d.status !== 'open') throw conflict('DEFECT_CHANGED', 'This defect has changed in the meantime. Refresh the page.'); };

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const before = await lockMain(db, auth, id);
    mustBeOpen(before);
    const moved = input.workPackageId !== before.jobId;
    const subId = moved ? await subOf(db, auth, before.projectId, input.workPackageId) : before.subId;
    await db.query(
      `UPDATE defects SET title = $2, place = $3, details = $4, due_on = $5, work_package_id = $6, sub_tenant_id = $7,
              assigned_at = CASE WHEN $8 THEN now() ELSE assigned_at END WHERE id = $1`,
      [id, input.title, input.place, input.details, input.dueOn, input.workPackageId, subId, subId !== before.subId]);
    const after = await find(db, auth, id);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed a defect on ${after.projectName}: ${after.title}`, before: facts(before), after: facts(after) });
    if (subId === before.subId) return;
    await addEvent(db, auth, id, 'assigned', after.subName ?? 'Own team');
    // They cannot open it any more, so the link goes to their jobs
    if (before.subId) await tellSub(db, before, 'A defect is no longer yours', `${before.title} · ${before.projectName}`, '/jobs-for-others');
    await tellAssigned(db, auth, after);
  });
  return get(auth, id);
}

const setStatus = (db, id, status) => db.query('UPDATE defects SET status = $2 WHERE id = $1', [id, status]);

// Locks a defect for the one who has to put it right
async function lockFixer(db, auth, id) {
  const d = await find(db, auth, id, 'FOR UPDATE OF d');
  if (d.subId ? d.subId !== auth.tenantId : !d.isMain) throw businessRule('NOT_YOURS_TO_FIX', `${d.subName} has to fix this defect.`);
  mustBeLive(d);
  mustBeOpen(d);
  return d;
}

export async function markFixed(auth, id, note) {
  await withTransaction(async (db) => {
    const d = await lockFixer(db, auth, id);
    await setStatus(db, id, 'fixed');
    await addEvent(db, auth, id, 'fixed', note);
    const who = d.subName ?? 'Your own team';
    const entry = { action: 'update', entityId: id, summary: `${who} fixed a defect on ${d.projectName}: ${d.title}`, before: { status: 'open' }, after: { status: 'fixed', note } };
    await audit(db, { ...auth, tenantId: d.mainId }, entry);
    if (d.subId) await audit(db, auth, entry);
    await tellMain(db, auth, d, `${who} fixed a defect. Please check it.`, `${d.title} · ${d.projectName}`);
  });
  return get(auth, id);
}

// Checked and good, or no longer needed
export async function close(auth, id, note) {
  await withTransaction(async (db) => {
    const d = await lockMain(db, auth, id);
    if (d.status === 'closed') throw conflict('DEFECT_CHANGED', 'This defect is already closed. Refresh the page.');
    await setStatus(db, id, 'closed');
    await addEvent(db, auth, id, 'closed', note);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Closed a defect on ${d.projectName}: ${d.title}`, before: { status: d.status }, after: { status: 'closed', note } });
    if (d.subId) await tellSub(db, d, `${d.mainName} closed a defect`, `${d.title} · ${d.projectName}`);
  });
  return get(auth, id);
}

// Not good yet, or the problem came back
export async function reopen(auth, id, note) {
  await withTransaction(async (db) => {
    const d = await lockMain(db, auth, id);
    if (d.status === 'open') throw conflict('DEFECT_CHANGED', 'This defect is already open. Refresh the page.');
    await setStatus(db, id, 'open');
    await addEvent(db, auth, id, 'reopened', note);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Reopened a defect on ${d.projectName}: ${d.title}`, before: { status: d.status }, after: { status: 'open', note } });
    if (d.subId) await tellSub(db, d, `${d.mainName}: a defect is not fixed yet`, `${d.title}: ${note}`);
    else await tellMain(db, auth, d, 'A defect is not fixed yet', `${d.title}: ${note}`);
  });
  return get(auth, id);
}

const lockForPhoto = async (db, auth, id) => mustBeOpen(await lockMain(db, auth, id));
export const photos = receiptsFor({ entityType: 'defect', lockDraft: lockForPhoto, get, audit, noun: 'photo', shared: true });
export const fixPhotos = receiptsFor({ entityType: 'defect_fix', lockDraft: lockFixer, get, audit, noun: 'photo', shared: true });
