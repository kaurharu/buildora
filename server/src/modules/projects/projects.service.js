// Project, stage and job rules (SRS 4.5 to 4.7)
import { query, withTransaction } from '../../db/pool.js';
import { AppError, errors, businessRule } from '../../lib/errors.js';
import { computeHealth } from '../../lib/health.js';
import { forecast } from '../../lib/forecast.js';
import { todayLocal } from '../../lib/dates.js';
import { recordAudit } from '../../lib/audit.js';
import { notify } from '../../lib/notify.js';
import { hasArea } from '../../lib/access.js';
import * as repo from './projects.repository.js';

const STAFF_ADMINS = ['owner', 'office_admin'];

// K3: one audit line per change. Pass db when the change runs inside a transaction.
const audit = (auth, entry, db = null) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });
const forbidden = (message = 'Not available for your role') => new AppError(403, 'FORBIDDEN', message);

// Photos and documents of a project are two separate areas
export function maySeeFiles(auth, kind) {
  if (kind === 'document') return hasArea(auth, 'documents');
  return auth.role === 'supervisor' ? hasArea(auth, 'photos') : hasArea(auth, 'projects', 'stages');
}

// FR-PRJ-06: a planned project shows In progress once its start date is reached
function effectiveStatus(p, today) {
  return p.status === 'planned' && p.start_date <= today ? 'in_progress' : p.status;
}

export function healthOf(p, today = todayLocal()) {
  // FR-PRG-06: a closed project keeps the colour it had on the day it closed
  const asOf = p.status === 'closed' && p.closed_at ? todayLocal(new Date(p.closed_at)) : today;
  return computeHealth({
    status: p.status,
    progressPct: p.progress_pct,
    jobsTotal: p.jobs_total,
    startDate: p.start_date,
    targetEndDate: p.target_end_date,
    today: asOf,
    greenMaxGap: p.health_green_gap,
    yellowMaxGap: p.health_yellow_gap,
  });
}

export function projectView(p, auth, today = todayLocal()) {
  const view = {
    id: p.id,
    name: p.name,
    street: p.street,
    suburb: p.suburb,
    state: p.state,
    postcode: p.postcode,
    propertyType: p.property_type,
    nccClass: p.ncc_class,
    latitude: p.latitude,
    longitude: p.longitude,
    startDate: p.start_date,
    targetEndDate: p.target_end_date,
    status: effectiveStatus(p, today),
    jobsTotal: p.jobs_total,
    jobsDone: p.jobs_done,
    progressPct: p.progress_pct,
    health: healthOf(p, today),
    supervisorNames: p.supervisor_names,
    completedAt: p.completed_at,
    closedAt: p.closed_at,
  };
  // FR-CLI-04: clients see progress only, no internal notes, crew or other people
  if (auth.role !== 'client') {
    Object.assign(view, { notes: p.notes, crewNeeded: p.crew_needed, geofenceM: p.geofence_m, clientNames: p.client_names, createdAt: p.created_at });
  }
  // C4: when the work is done at the speed of the last 4 weeks. Only for the people who can do something about it.
  if ([...STAFF_ADMINS, 'supervisor'].includes(auth.role)) {
    view.forecast = forecast({ status: p.status, jobsTotal: p.jobs_total, jobsDone: p.jobs_done, doneLately: p.done_lately, startDate: p.start_date, targetEndDate: p.target_end_date, today });
  }
  return view;
}

// Loads a project the user can see; 404 if outside their scope (DS-05)
async function load(auth, projectId) {
  const p = await repo.findProject(auth, projectId);
  if (!p) throw errors.notFound('Project');
  return p;
}

// FR-STG-01, 02, 05: owner, Office Admin, or a Site Supervisor assigned to the project
async function loadForSiteWork(auth, projectId) {
  const p = await load(auth, projectId);
  if (auth.role === 'supervisor') {
    if (!(await repo.isActiveAssignee(projectId, auth.userId))) throw forbidden();
  } else if (!STAFF_ADMINS.includes(auth.role)) {
    throw forbidden('You can view this project but not change it.');
  }
  if (p.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  return p;
}

async function loadForAdmin(auth, projectId) {
  if (!STAFF_ADMINS.includes(auth.role)) throw forbidden();
  const p = await load(auth, projectId);
  if (p.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  return p;
}

// ---------- Projects ----------

export async function list(auth, filters) {
  const today = todayLocal();
  return { items: (await repo.listProjects(auth, filters)).map((p) => projectView(p, auth, today)) };
}

export async function get(auth, projectId) {
  const p = await load(auth, projectId);
  const stages = await repo.findStagesWithJobs(auth.tenantId, projectId, { clientView: auth.role === 'client' });
  const team = await repo.findTeam(auth.tenantId, projectId);
  const assigned = ['supervisor', 'employee'].includes(auth.role) && (await repo.isActiveAssignee(projectId, auth.userId));
  const isOffice = STAFF_ADMINS.includes(auth.role);
  const canEdit = p.status !== 'closed' && hasArea(auth, 'stages') && (isOffice || (auth.role === 'supervisor' && assigned));
  const canManage = isOffice && hasArea(auth, 'projects') && p.status !== 'closed';
  // C6: assigned supervisors and workers add progress photos too
  const canAddPhotos = p.status !== 'closed' && maySeeFiles(auth, 'photo') && (isOffice || assigned);

  const visibleTeam =
    auth.role === 'client'
      ? team.filter((m) => m.role_on_project === 'supervisor' && m.status === 'active').map((m) => ({ fullName: m.full_name, roleOnProject: 'supervisor' }))
      : team.map((m) => ({ id: m.id, fullName: m.full_name, email: m.email, phone: m.phone, roleOnProject: m.role_on_project, status: m.status,
        ...(auth.role === 'owner' && m.role_on_project === 'supervisor' && { canSeeOrders: m.can_see_orders }) }));

  return {
    project: projectView(p, auth),
    stages: stages.map((s) => ({
      id: s.id, name: s.name, sortOrder: s.sort_order, jobsTotal: s.jobs_total, jobsDone: s.jobs_done, progressPct: s.progress_pct,
      photoCount: s.photo_count,
      jobs: auth.role === 'client' ? s.jobs.map(({ doneBy, ...j }) => j) : s.jobs,
    })),
    team: visibleTeam,
    permissions: {
      canEdit,
      canAddPhotos,
      canManage,
      canEditSpecs: canManage || (auth.role === 'supervisor' && assigned && p.status !== 'closed'),
      seesPhotos: maySeeFiles(auth, 'photo'),
      seesDocuments: maySeeFiles(auth, 'document'),
      canClose: auth.role === 'owner' && p.status !== 'closed',
      canDelete: canManage && p.jobs_done === 0,
    },
  };
}

// asClient says which of the two is meant when a person is on the team and a client. Left out, the person's role decides.
async function assignTx(db, auth, projectId, userId, asClient) {
  const m = asClient ? null : await repo.findMembership(auth.tenantId, userId);
  const staff = m?.status === 'active' ? m.role : null;
  const client = (asClient || (asClient === undefined && !['supervisor', 'employee'].includes(staff))) && (await repo.isActiveClient(auth.tenantId, userId));
  if (!staff && !client) throw errors.validation({ userId: 'Choose an active person from your business' });
  const roleOnProject = client ? 'client' : { supervisor: 'supervisor', employee: 'worker' }[staff];
  if (!roleOnProject) throw errors.validation({ userId: 'Only supervisors, employees and clients are assigned to projects' });
  await db.query(
    `INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project, created_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (project_id, user_id, (role_on_project = 'client')) DO UPDATE SET status = 'active', role_on_project = EXCLUDED.role_on_project`,
    [auth.tenantId, projectId, userId, roleOnProject, auth.userId],
  );
  return roleOnProject;
}

// Adds stages with their jobs after the ones that are there, inside the caller's transaction
async function insertStages(db, auth, projectId, stages) {
  const { rows } = await db.query(
    `INSERT INTO stages (tenant_id, project_id, name, sort_order, created_by)
     SELECT $1, $2, s.name, (SELECT COALESCE(max(sort_order), 0) FROM stages WHERE project_id = $2) + s.n, $4
       FROM unnest($3::text[]) WITH ORDINALITY AS s(name, n) ORDER BY s.n RETURNING id, sort_order`,
    [auth.tenantId, projectId, stages.map((s) => s.name), auth.userId]);
  const ids = rows.sort((a, b) => a.sort_order - b.sort_order).map((r) => r.id);
  const jobs = stages.flatMap((s, i) => s.jobs.map((title, j) => ({ stage: ids[i], title, n: j + 1 })));
  await db.query(
    `INSERT INTO jobs (tenant_id, project_id, stage_id, title, sort_order, created_by)
     SELECT $1, $2, j.stage, j.title, j.n, $6 FROM unnest($3::uuid[], $4::text[], $5::int[]) AS j(stage, title, n)`,
    [auth.tenantId, projectId, jobs.map((j) => j.stage), jobs.map((j) => j.title), jobs.map((j) => j.n), auth.userId]);
  await repo.recount(db, auth.tenantId, projectId, ids);
}

export async function importStages(auth, projectId, stages) {
  const p = await loadForSiteWork(auth, projectId);
  await withTransaction(async (db) => {
    await insertStages(db, auth, projectId, stages);
    await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Added ${stages.length} ${stages.length === 1 ? 'stage' : 'stages'} to ${p.name}`,
      after: { stages: stages.map((s) => s.name) } }, db);
  });
  return get(auth, projectId);
}

// FR-PRJ-01 to 03
export async function create(auth, input) {
  if (input.stages?.length && !hasArea(auth, 'stages')) throw errors.noAccess();
  const id = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO projects (tenant_id, name, street, suburb, state, postcode, property_type, ncc_class,
                             start_date, target_end_date, notes, crew_needed, created_by, latitude, longitude, geofence_m)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, COALESCE($16, 150)) RETURNING id`,
      [auth.tenantId, input.name, input.street, input.suburb, input.state ?? null, input.postcode ?? null,
        input.propertyType ?? null, input.nccClass ?? null, input.startDate, input.targetEndDate, input.notes,
        input.crewNeeded ?? null, auth.userId, input.latitude ?? null, input.longitude ?? null, input.geofenceM ?? null],
    );
    if (input.clientId) await assignTx(db, auth, rows[0].id, input.clientId, true);
    if (input.stages?.length) await insertStages(db, auth, rows[0].id, input.stages);
    await audit(auth, { action: 'create', entityType: 'project', entityId: rows[0].id, summary: `Created project ${input.name}`,
      after: { name: input.name, suburb: input.suburb, startDate: input.startDate, targetEndDate: input.targetEndDate } }, db);
    return rows[0].id;
  });
  return get(auth, id);
}

const COLUMN = {
  name: 'name', street: 'street', suburb: 'suburb', state: 'state', postcode: 'postcode', propertyType: 'property_type',
  nccClass: 'ncc_class', startDate: 'start_date', targetEndDate: 'target_end_date', notes: 'notes', crewNeeded: 'crew_needed', geofenceM: 'geofence_m', latitude: 'latitude', longitude: 'longitude',
};

export async function update(auth, projectId, input) {
  const p = await loadForAdmin(auth, projectId);
  const start = input.startDate ?? p.start_date;
  const end = input.targetEndDate ?? p.target_end_date;
  if (end < start) throw errors.validation({ targetEndDate: 'The target end date must be on or after the start date' });
  const sets = [];
  const params = [auth.tenantId, projectId];
  for (const [key, value] of Object.entries(input)) {
    if (!(key in COLUMN) || value === undefined) continue;
    params.push(value);
    sets.push(`${COLUMN[key]} = $${params.length}`);
  }
  if (sets.length) {
    await withTransaction(async (db) => {
      await db.query(`UPDATE projects SET ${sets.join(', ')} WHERE tenant_id = $1 AND id = $2`, params);
      const keys = Object.keys(input).filter((k) => k in COLUMN && input[k] !== undefined);
      await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Changed project ${p.name}`,
        before: Object.fromEntries(keys.map((k) => [k, p[COLUMN[k]] ?? null])), after: Object.fromEntries(keys.map((k) => [k, input[k]])) }, db);
    });
  }
  return get(auth, projectId);
}

// FR-PRJ-08: delete only while no job is ticked
export async function remove(auth, projectId) {
  const p = await loadForAdmin(auth, projectId);
  if (p.jobs_done > 0) {
    throw businessRule('HAS_TICKED_JOBS', 'This project has completed jobs, so it cannot be deleted. Close it instead.');
  }
  const { rowCount: hasOrders } = await query('SELECT 1 FROM orders WHERE tenant_id = $1 AND project_id = $2 LIMIT 1', [auth.tenantId, projectId]);
  if (hasOrders) throw businessRule('PROJECT_HAS_ORDERS', 'This project has orders, so it cannot be deleted. Close it instead.');
  const { rowCount: hasVariations } = await query(`SELECT 1 FROM variations WHERE tenant_id = $1 AND project_id = $2 AND status = 'approved' LIMIT 1`, [auth.tenantId, projectId]);
  if (hasVariations) throw businessRule('PROJECT_HAS_VARIATIONS', 'This project has approved variations, so it cannot be deleted. Close it instead.');
  const { rowCount: hasInvoices } = await query(`SELECT 1 FROM invoices WHERE tenant_id = $1 AND project_id = $2 AND status <> 'draft' LIMIT 1`, [auth.tenantId, projectId]);
  if (hasInvoices) throw businessRule('PROJECT_HAS_INVOICES', 'This project has invoices, so it cannot be deleted. Close it instead.');
  const { rowCount: hasHours } = await query('SELECT 1 FROM time_entries WHERE tenant_id = $1 AND project_id = $2 LIMIT 1', [auth.tenantId, projectId]);
  if (hasHours) throw businessRule('PROJECT_HAS_HOURS', 'People have clocked in on this project, so it cannot be deleted. Close it instead.');
  const { rowCount: hasClaims } = await query('SELECT 1 FROM expense_claims WHERE tenant_id = $1 AND project_id = $2 LIMIT 1', [auth.tenantId, projectId]);
  if (hasClaims) throw businessRule('PROJECT_HAS_CLAIMS', 'This project has expense claims, so it cannot be deleted. Close it instead.');
  const { rowCount: hasSubs } = await query(
    `SELECT 1 FROM work_packages WHERE tenant_id = $1 AND project_id = $2 AND status NOT IN ('not_assigned', 'in_house', 'planned', 'declined') LIMIT 1`,
    [auth.tenantId, projectId],
  );
  if (hasSubs) throw businessRule('PROJECT_HAS_SUBCONTRACTORS', 'Subcontractors have jobs on this project, so it cannot be deleted. Close it instead.');
  const { rowCount: hasDefects } = await query('SELECT 1 FROM defects WHERE tenant_id = $1 AND project_id = $2 LIMIT 1', [auth.tenantId, projectId]);
  if (hasDefects) throw businessRule('PROJECT_HAS_DEFECTS', 'This project has defects, so it cannot be deleted. Close it instead.');
  const { rowCount: hasSafetyRecords } = await query(
    `SELECT 1 FROM toolbox_talks WHERE tenant_id = $1 AND project_id = $2 UNION ALL SELECT 1 FROM incidents WHERE tenant_id = $1 AND project_id = $2
     UNION ALL SELECT 1 FROM site_inductions i JOIN induction_records r ON r.induction_id = i.id WHERE i.tenant_id = $1 AND i.project_id = $2
     UNION ALL SELECT 1 FROM swms_project_history h JOIN swms_revisions r ON r.swms_id = h.swms_id JOIN swms_signatures g ON g.revision_id = r.id WHERE r.tenant_id = $1 AND h.project_id = $2 LIMIT 1`, [auth.tenantId, projectId]);
  if (hasSafetyRecords) throw businessRule('PROJECT_HAS_WHS', 'This project has safety records, so it cannot be deleted. Close it instead.');
  const { rowCount: hasDiary } = await query('SELECT 1 FROM diary_entries WHERE tenant_id = $1 AND project_id = $2 LIMIT 1', [auth.tenantId, projectId]);
  if (hasDiary) throw businessRule('PROJECT_HAS_DIARY', 'This project has a site diary, so it cannot be deleted. Close it instead.');
  const { rowCount: hasEquipment } = await query(
    `SELECT 1 FROM asset_bookings WHERE tenant_id = $1 AND project_id = $2 UNION ALL SELECT 1 FROM asset_checkouts WHERE tenant_id = $1 AND project_id = $2
     UNION ALL SELECT 1 FROM hires WHERE tenant_id = $1 AND project_id = $2 LIMIT 1`, [auth.tenantId, projectId]);
  if (hasEquipment) throw businessRule('PROJECT_HAS_EQUIPMENT', 'Equipment was booked or hired for this project, so it cannot be deleted. Close it instead.');
  await withTransaction(async (db) => {
    await db.query(`DELETE FROM projects WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, projectId]);
    await audit(auth, { action: 'delete', entityType: 'project', entityId: projectId, summary: `Deleted project ${p.name}`,
      before: { name: p.name, suburb: p.suburb, status: p.status } }, db);
  });
}

// FR-PRJ-06: owner or Office Admin marks Completed
export async function complete(auth, projectId) {
  const p = await loadForAdmin(auth, projectId);
  if (p.status === 'completed') throw businessRule('ALREADY_COMPLETED', 'This project is already completed.');
  await query(`UPDATE projects SET status = 'completed', completed_at = now() WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, projectId]);
  await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Marked project ${p.name} completed`,
    before: { status: p.status }, after: { status: 'completed' } });
  return get(auth, projectId);
}

// FR-PRJ-06, 07 and FR-CLI-03: only the owner closes; client access becomes Archived
export async function close(auth, projectId) {
  if (auth.role !== 'owner') throw forbidden('Only the business owner can close a project.');
  const p = await loadForAdmin(auth, projectId);
  await withTransaction(async (db) => {
    await audit(auth, { action: 'update', entityType: 'project', entityId: projectId, summary: `Closed project ${p.name}`,
      before: { status: p.status }, after: { status: 'closed' } }, db);
    await db.query(`UPDATE projects SET status = 'closed', closed_at = now() WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, projectId]);
    await db.query(
      `UPDATE project_assignments SET status = 'archived' WHERE tenant_id = $1 AND project_id = $2 AND role_on_project = 'client'`,
      [auth.tenantId, projectId],
    );
  });
  return get(auth, projectId);
}

// FR-PRJ-05, FR-CLI-02
export async function assign(auth, projectId, { userId, asClient }) {
  const p = await loadForAdmin(auth, projectId);
  await withTransaction(async (db) => {
    const roleOnProject = await assignTx(db, auth, projectId, userId, asClient);
    // 6.4: the person hears about it in the app
    await notify(db, { tenantId: auth.tenantId, userIds: [userId], exceptUserId: roleOnProject === 'client' ? null : auth.userId, forClient: roleOnProject === 'client', kind: 'assigned',
      title: `You were added to ${p.name}`, link: `/projects/${projectId}` });
    await audit(auth, { action: 'create', entityType: 'assignment', entityId: projectId, summary: `Added a person to ${p.name}`, after: { userId } }, db);
  });
  return get(auth, projectId);
}

export async function unassign(auth, projectId, userId, asClient) {
  const p = await loadForAdmin(auth, projectId);
  await query(`DELETE FROM project_assignments WHERE tenant_id = $1 AND project_id = $2 AND user_id = $3 AND ($4::boolean IS NULL OR (role_on_project = 'client') = $4)`, [auth.tenantId, projectId, userId, asClient ?? null]);
  await audit(auth, { action: 'delete', entityType: 'assignment', entityId: projectId, summary: `Removed a person from ${p.name}`, before: { userId } });
  return get(auth, projectId);
}

// The owner decides for each project whether a supervisor sees its orders, their emails and deliveries
export async function setSeesOrders(db, auth, projectId, userId, allowed) {
  const { rows: [a] } = await db.query(
    `SELECT pa.id, pa.can_see_orders, u.full_name AS person, p.name AS project FROM project_assignments pa JOIN users u ON u.id = pa.user_id JOIN projects p ON p.id = pa.project_id
      WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.user_id = $3 AND pa.role_on_project = 'supervisor' FOR UPDATE OF pa`, [auth.tenantId, projectId, userId]);
  if (!a) throw errors.notFound('Supervisor');
  if (a.can_see_orders === allowed) return;
  await db.query('UPDATE project_assignments SET can_see_orders = $2 WHERE id = $1', [a.id, allowed]);
  await audit(auth, { action: 'update', entityType: 'assignment', entityId: projectId, summary: `${allowed ? 'Opened' : 'Closed'} the orders of ${a.project} for ${a.person}`,
    before: { canSeeOrders: !allowed }, after: { canSeeOrders: allowed } }, db);
}

export async function changeSeesOrders(auth, projectId, userId, allowed) {
  await withTransaction((db) => setSeesOrders(db, auth, projectId, userId, allowed));
  return get(auth, projectId);
}

// ---------- Stages (FR-STG-01, 03, 04) ----------

async function findStage(auth, stageId) {
  const { rows } = await query(`SELECT id, project_id, name FROM stages WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, stageId]);
  if (!rows[0]) throw errors.notFound('Stage');
  return rows[0];
}

export async function addStage(auth, projectId, name) {
  const p = await loadForSiteWork(auth, projectId);
  const { rows } = await query(
    `INSERT INTO stages (tenant_id, project_id, name, sort_order, created_by)
     VALUES ($1, $2, $3, (SELECT COALESCE(max(sort_order), 0) + 1 FROM stages WHERE project_id = $2), $4) RETURNING id`,
    [auth.tenantId, projectId, name, auth.userId],
  );
  await audit(auth, { action: 'create', entityType: 'stage', entityId: rows[0].id, summary: `Added stage ${name} to ${p.name}`, after: { name, projectId } });
  return get(auth, projectId);
}

export async function renameStage(auth, stageId, name) {
  const s = await findStage(auth, stageId);
  await loadForSiteWork(auth, s.project_id);
  await query(`UPDATE stages SET name = $3 WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, stageId, name]);
  await audit(auth, { action: 'update', entityType: 'stage', entityId: stageId, summary: `Renamed stage ${s.name} to ${name}`, before: { name: s.name }, after: { name } });
  return get(auth, s.project_id);
}

// "Mark stage complete": ticks every open job of the stage in one go
export async function completeStage(auth, stageId) {
  const s = await findStage(auth, stageId);
  await loadForSiteWork(auth, s.project_id);
  await withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `UPDATE jobs SET is_done = true, done_at = now(), done_by = $3 WHERE tenant_id = $1 AND stage_id = $2 AND is_done = false`, [auth.tenantId, stageId, auth.userId]);
    if (!rowCount) return;
    await audit(auth, { action: 'update', entityType: 'stage', entityId: stageId, summary: `Marked stage ${s.name} complete`, after: { jobsTicked: rowCount } }, db);
    await repo.recount(db, auth.tenantId, s.project_id, [stageId]);
  });
  return get(auth, s.project_id);
}

export async function deleteStage(auth, stageId) {
  const s = await findStage(auth, stageId);
  await loadForSiteWork(auth, s.project_id);
  await withTransaction(async (db) => {
    await db.query(`DELETE FROM stages WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, stageId]);
    await audit(auth, { action: 'delete', entityType: 'stage', entityId: stageId, summary: `Deleted stage ${s.name}`, before: { name: s.name, projectId: s.project_id } }, db);
    await repo.recount(db, auth.tenantId, s.project_id);
  });
  return get(auth, s.project_id);
}

// ids: every stage id of the project in the new order
async function reorder(db, table, parentColumn, parentId, tenantId, ids) {
  const { rows } = await db.query(`SELECT id FROM ${table} WHERE tenant_id = $1 AND ${parentColumn} = $2`, [tenantId, parentId]);
  const current = new Set(rows.map((r) => r.id));
  if (current.size !== ids.length || !ids.every((id) => current.has(id))) {
    throw errors.validation({ ids: 'Send every item once, in the new order' });
  }
  for (const [i, id] of ids.entries()) {
    await db.query(`UPDATE ${table} SET sort_order = $3 WHERE tenant_id = $1 AND id = $2`, [tenantId, id, i + 1]);
  }
}

export async function reorderStages(auth, projectId, ids) {
  await loadForSiteWork(auth, projectId);
  await withTransaction((db) => reorder(db, 'stages', 'project_id', projectId, auth.tenantId, ids));
  return get(auth, projectId);
}

// ---------- Jobs (FR-STG-02, 05; FR-PRG-01 to 03) ----------

async function findJob(auth, jobId) {
  const { rows } = await query(`SELECT id, project_id, stage_id, title, is_done FROM jobs WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, jobId]);
  if (!rows[0]) throw errors.notFound('Job');
  return rows[0];
}

export async function addJob(auth, stageId, title) {
  const s = await findStage(auth, stageId);
  await loadForSiteWork(auth, s.project_id);
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO jobs (tenant_id, project_id, stage_id, title, sort_order, created_by)
       VALUES ($1, $2, $3, $4, (SELECT COALESCE(max(sort_order), 0) + 1 FROM jobs WHERE stage_id = $3), $5) RETURNING id`,
      [auth.tenantId, s.project_id, stageId, title, auth.userId],
    );
    await audit(auth, { action: 'create', entityType: 'job', entityId: rows[0].id, summary: `Added job ${title} to stage ${s.name}`, after: { title, stageId } }, db);
    await repo.recount(db, auth.tenantId, s.project_id, [stageId]);
  });
  return get(auth, s.project_id);
}

export async function renameJob(auth, jobId, title) {
  const j = await findJob(auth, jobId);
  await loadForSiteWork(auth, j.project_id);
  await query(`UPDATE jobs SET title = $3 WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, jobId, title]);
  await audit(auth, { action: 'update', entityType: 'job', entityId: jobId, summary: `Renamed job ${j.title} to ${title}`, before: { title: j.title }, after: { title } });
  return get(auth, j.project_id);
}

export async function deleteJob(auth, jobId) {
  const j = await findJob(auth, jobId);
  await loadForSiteWork(auth, j.project_id);
  await withTransaction(async (db) => {
    await db.query(`DELETE FROM jobs WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, jobId]);
    await audit(auth, { action: 'delete', entityType: 'job', entityId: jobId, summary: `Deleted job ${j.title}`, before: { title: j.title, isDone: j.is_done } }, db);
    await repo.recount(db, auth.tenantId, j.project_id, [j.stage_id]);
  });
  return get(auth, j.project_id);
}

export async function reorderJobs(auth, stageId, ids) {
  const s = await findStage(auth, stageId);
  await loadForSiteWork(auth, s.project_id);
  await withTransaction((db) => reorder(db, 'jobs', 'stage_id', stageId, auth.tenantId, ids));
  return get(auth, s.project_id);
}

// Tick or untick. Idempotent: ticking a done job changes nothing (System Design 5.2).
export async function setJobDone(auth, jobId, done) {
  const j = await findJob(auth, jobId);
  await loadForSiteWork(auth, j.project_id);
  await withTransaction(async (db) => {
    // Only a real change is logged: ticking a job that is already done writes nothing
    if (j.is_done !== done) {
      await audit(auth, { action: 'update', entityType: 'job', entityId: jobId, summary: `${done ? 'Ticked' : 'Unticked'} job ${j.title}`,
        before: { isDone: j.is_done }, after: { isDone: done } }, db);
    }
    await db.query(
      done
        ? `UPDATE jobs SET is_done = true, done_at = now(), done_by = $3 WHERE tenant_id = $1 AND id = $2 AND is_done = false`
        : `UPDATE jobs SET is_done = false, done_at = NULL, done_by = NULL WHERE tenant_id = $1 AND id = $2 AND is_done = true`,
      done ? [auth.tenantId, jobId, auth.userId] : [auth.tenantId, jobId],
    );
    await repo.recount(db, auth.tenantId, j.project_id, [j.stage_id]);
  });
  return get(auth, j.project_id);
}
