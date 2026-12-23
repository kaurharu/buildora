// Incident reports (I3). The office, or a supervisor on their own projects, reports and follows up. Only the office closes one,
// and only after every action is done. A report is never deleted, and each change is in the activity log.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findProject } from '../projects/projects.repository.js';

const TYPE = 'incident';
export const SEVERITY = { near_miss: 'Near miss', minor: 'Minor', serious: 'Serious', critical: 'Critical' };
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: TYPE, ...entry });

const SELECT = `
  SELECT i.id, i.project_id AS "projectId", p.name AS "projectName", p.status AS "projectStatus", i.title, i.severity, i.happened_on AS "happenedOn",
         to_char(i.happened_at, 'HH24:MI') AS "happenedAt", i.place, i.description, i.injured, i.first_response AS "firstResponse",
         i.regulator_told_on AS "regulatorToldOn", i.regulator_reference AS "regulatorReference", i.status, i.created_at AS "reportedAt",
         r.full_name AS "reportedBy", i.closed_at AS "closedAt", c.full_name AS "closedBy",
         (SELECT count(*)::int FROM incident_actions a WHERE a.incident_id = i.id AND a.done_at IS NULL) AS "openActions"
    FROM incidents i JOIN projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id
    JOIN users r ON r.id = i.reported_by LEFT JOIN users c ON c.id = i.closed_by
   WHERE i.tenant_id = $1`;

export async function list(auth, { status, limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND i.status = $2 AND ($3::uuid IS NULL OR EXISTS (
        SELECT 1 FROM project_assignments pa WHERE pa.project_id = i.project_id AND pa.user_id = $3 AND pa.role_on_project = 'supervisor' AND pa.status = 'active'))
      ORDER BY i.happened_on DESC, i.happened_at DESC, i.id LIMIT $4 OFFSET $5`,
    [auth.tenantId, status, auth.role === 'supervisor' ? auth.userId : null, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return {
    items: page.rows.map(({ id, projectName, title, severity, happenedOn, status: s, openActions }) => ({ id, projectName, title, severity, happenedOn, status: s, openActions })),
    hasMore: page.hasMore,
  };
}

async function find(db, auth, id, lock = '') {
  const { rows: [i] } = await db.query(`${SELECT} AND i.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!i || (auth.role === 'supervisor' && !(await findProject(auth, i.projectId)))) throw errors.notFound('Incident');
  return i;
}

// Who can get an action: only people who may open the report, because it can say who was hurt and how
const PEOPLE = `
  SELECT u.id, u.full_name AS name FROM memberships m JOIN users u ON u.id = m.user_id
   WHERE m.tenant_id = $1 AND m.status = 'active' AND (m.role = 'owner' OR (m.role = 'office_admin' AND 'whs' = ANY(m.permissions)) OR (m.role = 'supervisor' AND 'incidents' = ANY(m.permissions) AND EXISTS (
     SELECT 1 FROM project_assignments pa WHERE pa.project_id = $2 AND pa.user_id = m.user_id AND pa.role_on_project = 'supervisor' AND pa.status = 'active')))`;

export async function get(auth, id) {
  const i = await find({ query }, auth, id);
  const today = todayLocal();
  const [{ rows: witnesses }, { rows: actions }, { rows: people }, photos] = await Promise.all([
    query('SELECT id, name, contact, statement FROM incident_witnesses WHERE incident_id = $1 ORDER BY created_at, id', [id]),
    query(`SELECT a.id, a.task, a.due_on AS "dueOn", a.done_at AS "doneAt", u.full_name AS "assignedTo", d.full_name AS "doneBy"
             FROM incident_actions a JOIN users u ON u.id = a.assigned_to LEFT JOIN users d ON d.id = a.done_by WHERE a.incident_id = $1 ORDER BY a.due_on, a.created_at, a.id`, [id]),
    query(`${PEOPLE} ORDER BY lower(u.full_name), u.id`, [auth.tenantId, i.projectId]),
    receiptViews(auth.tenantId, TYPE, id),
  ]);
  const canChange = i.status === 'open';
  return {
    ...i, canChange, canClose: auth.role !== 'supervisor', witnesses, photos, people: canChange ? people : [],
    actions: actions.map((a) => ({ ...a, overdue: !a.doneAt && a.dueOn < today })),
  };
}

function checkDay(input) {
  const today = todayLocal();
  if (input.happenedOn > today) throw errors.validation({ happenedOn: 'This day has not come yet' });
  if (input.happenedOn < addDays(today, -365)) throw errors.validation({ happenedOn: 'Choose a day in the last year' });
}
const values = (i) => [i.title, i.severity, i.happenedOn, i.happenedAt, i.place, i.description, i.injured, i.firstResponse];
// Health details stay in the report itself, not in the activity log
const facts = (i) => ({ title: i.title, severity: SEVERITY[i.severity], happenedOn: i.happenedOn, happenedAt: i.happenedAt, place: i.place, description: i.description, firstResponse: i.firstResponse });

// Also on a closed project: a safety report has to be possible at any time
export async function create(auth, input) {
  checkDay(input);
  const project = await findProject(auth, input.projectId);
  if (!project) throw errors.validation({ projectId: 'Choose one of your projects' });
  const id = await withTransaction(async (db) => {
    const { rows: [i] } = await db.query(
      `INSERT INTO incidents (tenant_id, project_id, reported_by, title, severity, happened_on, happened_at, place, description, injured, first_response)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`, [auth.tenantId, input.projectId, auth.userId, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: i.id, summary: `Reported an incident on ${project.name}: ${input.title}`, after: facts(input) });
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId, 'whs'), exceptUserId: auth.userId, kind: 'safety',
      title: `${SEVERITY[input.severity]} incident on ${project.name}`, body: input.title, link: `/incidents/${i.id}` });
    return i.id;
  });
  return get(auth, id);
}

async function lockOpen(db, auth, id) {
  const i = await find(db, auth, id, 'FOR UPDATE OF i');
  if (i.status !== 'open') throw businessRule('INCIDENT_CLOSED', 'This incident is closed. The office has to open it again first.');
  return i;
}
// Runs one change on an open incident and answers with the whole report
async function change(auth, id, work) {
  await withTransaction(async (db) => work(db, await lockOpen(db, auth, id)));
  return get(auth, id);
}

export function update(auth, id, input) {
  checkDay(input);
  return change(auth, id, async (db, before) => {
    await db.query(
      `UPDATE incidents SET title = $2, severity = $3, happened_on = $4, happened_at = $5, place = $6, description = $7, injured = $8, first_response = $9 WHERE id = $1`, [id, ...values(input)]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the incident report ${input.title}`, before: facts(before), after: facts(input) });
  });
}

export function setRegulator(auth, id, { toldOn, reference }) {
  if (toldOn && toldOn > todayLocal()) throw errors.validation({ toldOn: 'This day has not come yet' });
  return change(auth, id, async (db, i) => {
    if (toldOn && toldOn < i.happenedOn) throw errors.validation({ toldOn: 'This is before the incident' });
    await db.query('UPDATE incidents SET regulator_told_on = $2, regulator_reference = $3 WHERE id = $1', [id, toldOn, reference]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed when the regulator was told about ${i.title}`,
      before: { toldOn: i.regulatorToldOn, reference: i.regulatorReference }, after: { toldOn, reference } });
  });
}

export const addWitness = (auth, id, w) => change(auth, id, async (db, i) => {
  await db.query('INSERT INTO incident_witnesses (incident_id, name, contact, statement) VALUES ($1, $2, $3, $4)', [id, w.name, w.contact, w.statement]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Added witness ${w.name} to the incident ${i.title}` });
});

export const removeWitness = (auth, id, witnessId) => change(auth, id, async (db, i) => {
  const { rows: [w] } = await db.query('DELETE FROM incident_witnesses WHERE incident_id = $1 AND id = $2 RETURNING name', [id, witnessId]);
  if (!w) throw errors.notFound('Witness');
  await audit(db, auth, { action: 'update', entityId: id, summary: `Removed witness ${w.name} from the incident ${i.title}` });
});

export function addAction(auth, id, a) {
  if (a.dueOn < todayLocal()) throw errors.validation({ dueOn: 'Choose today or a later day' });
  return change(auth, id, async (db, i) => {
    const { rowCount } = await db.query(`${PEOPLE} AND u.id = $3`, [auth.tenantId, i.projectId, a.assignedTo]);
    if (!rowCount) throw errors.validation({ assignedTo: 'Choose a person from the list' });
    await db.query('INSERT INTO incident_actions (incident_id, task, assigned_to, due_on) VALUES ($1, $2, $3, $4)', [id, a.task, a.assignedTo, a.dueOn]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Added an action to the incident ${i.title}: ${a.task}`, after: { dueOn: a.dueOn } });
    await notify(db, { tenantId: auth.tenantId, userIds: [a.assignedTo], exceptUserId: auth.userId, kind: 'safety', title: 'Safety action for you', body: a.task, link: `/incidents/${id}` });
  });
}

export const setActionDone = (auth, id, actionId, done) => change(auth, id, async (db, i) => {
  const { rows: [a] } = await db.query(
    `UPDATE incident_actions SET done_at = CASE WHEN $3 THEN now() END, done_by = CASE WHEN $3 THEN $4::uuid END WHERE incident_id = $1 AND id = $2 RETURNING task`, [id, actionId, done, auth.userId]);
  if (!a) throw errors.notFound('Action');
  await audit(db, auth, { action: 'update', entityId: id, summary: `${done ? 'Finished' : 'Reopened'} an action of the incident ${i.title}: ${a.task}` });
});

export const close = (auth, id) => change(auth, id, async (db, i) => {
  if (i.openActions) throw businessRule('ACTIONS_OPEN', 'Finish every action before you close this incident.');
  const { rowCount: hasAction } = await db.query('SELECT 1 FROM incident_actions WHERE incident_id = $1 LIMIT 1', [id]);
  if (!hasAction) throw businessRule('NO_ACTIONS', 'Add at least one action first: what stops this from happening again?');
  await db.query(`UPDATE incidents SET status = 'closed', closed_at = now(), closed_by = $2 WHERE id = $1`, [id, auth.userId]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Closed the incident ${i.title}`, before: { status: 'open' }, after: { status: 'closed' } });
});

export async function reopen(auth, id) {
  await withTransaction(async (db) => {
    const i = await find(db, auth, id, 'FOR UPDATE OF i');
    if (i.status === 'open') return; // a double tap changes nothing
    await db.query(`UPDATE incidents SET status = 'open', closed_at = NULL, closed_by = NULL WHERE id = $1`, [id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Opened the incident ${i.title} again`, before: { status: 'closed' }, after: { status: 'open' } });
  });
  return get(auth, id);
}

export const photos = receiptsFor({ entityType: TYPE, lockDraft: lockOpen, get, audit, noun: 'photo', shared: true });
