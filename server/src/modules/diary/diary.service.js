// The site diary (1.24). The writer can correct an entry on the day they wrote it and on the next day.
// After that nobody can: a diary is only worth something later if it was not changed later.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { deleteReceipts, receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findProject } from '../projects/projects.repository.js';

const TYPE = 'diary';
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'diary', ...entry });

// crew: how many people clocked in on this site that day
const SELECT = `
  SELECT d.id, d.project_id AS "projectId", p.name AS "projectName", p.status AS "projectStatus", d.day, d.weather, d.hours_lost::float8 AS "hoursLost", d.notes,
         d.written_by AS "writerId", u.full_name AS "writtenBy", d.created_at AS "createdAt", (d.created_at AT TIME ZONE '${env.timeZone}')::date AS "writtenOn",
         (SELECT count(DISTINCT t.user_id)::int FROM time_entries t WHERE t.tenant_id = d.tenant_id AND t.project_id = d.project_id AND t.work_date = d.day) AS crew,
         (SELECT count(*)::int FROM files f WHERE f.tenant_id = d.tenant_id AND f.entity_type = '${TYPE}' AND f.entity_id = d.id AND f.status = 'ready' AND f.deleted_at IS NULL) AS "photoCount"
    FROM diary_entries d JOIN projects p ON p.id = d.project_id JOIN users u ON u.id = d.written_by
   WHERE d.tenant_id = $1`;

function whyFixed(auth, d) {
  if (d.projectStatus === 'closed') return 'This project is closed and read-only.';
  if (d.writerId !== auth.userId) return `Only ${d.writtenBy} can change this entry.`;
  if (todayLocal() > addDays(d.writtenOn, 1)) return 'An entry can only be changed on the day it was written and on the next day.';
  return null;
}
const view = (auth, { writerId, writtenOn, ...d }) => ({ ...d, canChange: !whyFixed(auth, { writerId, writtenOn, ...d }) });

export async function list(auth, { projectId, q, limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.project_id = d.project_id AND pa.user_id = $2 AND pa.role_on_project = 'supervisor' AND pa.status = 'active'))
       AND ($3::uuid IS NULL OR d.project_id = $3) AND ($4 = '' OR strpos(lower(d.notes), lower($4)) > 0)
      ORDER BY d.day DESC, d.created_at DESC, d.id LIMIT $5 OFFSET $6`,
    [auth.tenantId, auth.role === 'supervisor' ? auth.userId : null, projectId, q, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows.map((d) => view(auth, d)), hasMore: page.hasMore };
}

async function find(db, auth, id, lock = '') {
  const { rows: [d] } = await db.query(`${SELECT} AND d.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!d || (auth.role === 'supervisor' && !(await findProject(auth, d.projectId)))) throw errors.notFound('Diary entry');
  return d;
}

export async function get(auth, id) {
  const [d, photos] = await Promise.all([find({ query }, auth, id), receiptViews(auth.tenantId, TYPE, id)]);
  return { ...view(auth, d), photos };
}

function checkDay(input) {
  const today = todayLocal();
  if (input.day > today || input.day < addDays(today, -7)) throw errors.validation({ day: 'Choose today or one of the last 7 days' });
}

export async function create(auth, input) {
  checkDay(input);
  const project = await findProject(auth, input.projectId);
  if (!project) throw errors.validation({ projectId: 'Choose one of your projects' });
  if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  const id = await withTransaction(async (db) => {
    const { rows: [d] } = await db.query(
      'INSERT INTO diary_entries (tenant_id, project_id, day, weather, hours_lost, notes, written_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [auth.tenantId, input.projectId, input.day, input.weather, input.hoursLost, input.notes, auth.userId]);
    await audit(db, auth, { action: 'create', entityId: d.id, summary: `Wrote in the site diary of ${project.name}` });
    return d.id;
  });
  return get(auth, id);
}

async function lockOpen(db, auth, id) {
  const d = await find(db, auth, id, 'FOR UPDATE OF d');
  const why = whyFixed(auth, d);
  if (why) throw businessRule('DIARY_FIXED', why);
  return d;
}

export async function update(auth, id, input) {
  await withTransaction(async (db) => {
    const d = await lockOpen(db, auth, id);
    if (input.day !== d.day) checkDay(input);
    await db.query('UPDATE diary_entries SET day = $2, weather = $3, hours_lost = $4, notes = $5 WHERE id = $1', [id, input.day, input.weather, input.hoursLost, input.notes]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the site diary of ${d.projectName}`,
      before: { day: d.day, weather: d.weather, hoursLost: d.hoursLost, notes: d.notes }, after: input });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  const paths = await withTransaction(async (db) => {
    const d = await lockOpen(db, auth, id);
    const files = await deleteReceipts(db, auth.tenantId, TYPE, id);
    await db.query('DELETE FROM diary_entries WHERE id = $1', [id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted an entry from the site diary of ${d.projectName}`, before: { day: d.day, notes: d.notes } });
    return files;
  });
  if (paths.length) await storage.remove(paths);
}

export const photos = receiptsFor({ entityType: TYPE, lockDraft: lockOpen, get, audit, noun: 'photo' });
