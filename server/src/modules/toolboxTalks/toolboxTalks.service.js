// Toolbox talks (I2). The office, or a supervisor on their own projects, writes down the talk and passes the phone around
// for the signatures. After finishing it is a safety record: nobody can change or delete it.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { deleteReceipts, listReceipts, receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findProject } from '../projects/projects.repository.js';

const TYPE = 'toolbox_talk';
const MAX_ATTENDEES = 100;
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: TYPE, ...entry });

const SELECT = `
  SELECT t.id, t.project_id AS "projectId", p.name AS "projectName", p.status AS "projectStatus", t.held_on AS "heldOn", t.topic, t.notes,
         t.finished_at AS "finishedAt", u.full_name AS "ledBy", (SELECT count(*)::int FROM toolbox_attendees a WHERE a.talk_id = t.id) AS signed
    FROM toolbox_talks t JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id JOIN users u ON u.id = t.led_by
   WHERE t.tenant_id = $1`;

export async function list(auth, { limit, offset }) {
  const { rows } = await query(
    `${SELECT} AND ($2::uuid IS NULL OR EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.project_id = t.project_id AND pa.user_id = $2 AND pa.role_on_project = 'supervisor' AND pa.status = 'active'))
      ORDER BY (t.finished_at IS NOT NULL), t.held_on DESC, t.created_at DESC, t.id LIMIT $3 OFFSET $4`,
    [auth.tenantId, auth.role === 'supervisor' ? auth.userId : null, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows, hasMore: page.hasMore };
}

async function find(db, auth, id, lock = '') {
  const { rows: [t] } = await db.query(`${SELECT} AND t.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!t || (auth.role === 'supervisor' && !(await findProject(auth, t.projectId)))) throw errors.notFound('Toolbox talk');
  return t;
}

export async function get(auth, id) {
  const t = await find({ query }, auth, id);
  const [{ rows: attendees }, photos, { rows: people }] = await Promise.all([
    query('SELECT id, name, company, signature, signed_at AS "signedAt" FROM toolbox_attendees WHERE talk_id = $1 ORDER BY signed_at, id', [id]),
    receiptViews(auth.tenantId, TYPE, id),
    // The team of the project that has not signed yet
    query(
      `SELECT u.id, u.full_name AS name FROM project_assignments pa
         JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active' JOIN users u ON u.id = pa.user_id
        WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.status = 'active' AND pa.role_on_project IN ('worker', 'supervisor')
          AND NOT EXISTS (SELECT 1 FROM toolbox_attendees a WHERE a.talk_id = $3 AND a.user_id = u.id) ORDER BY lower(u.full_name), u.id`, [auth.tenantId, t.projectId, id]),
  ]);
  const canChange = !t.finishedAt && t.projectStatus !== 'closed';
  return { ...t, canChange, attendees, photos, people: canChange ? people : [] };
}

function checkDay(input) {
  const today = todayLocal();
  if (input.heldOn > today || input.heldOn < addDays(today, -30)) throw errors.validation({ heldOn: 'Choose today or a day in the last 30 days' });
}

export async function create(auth, input) {
  checkDay(input);
  const project = await findProject(auth, input.projectId);
  if (!project) throw errors.validation({ projectId: 'Choose one of your projects' });
  if (project.status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  const id = await withTransaction(async (db) => {
    const { rows: [t] } = await db.query(
      'INSERT INTO toolbox_talks (tenant_id, project_id, held_on, topic, notes, led_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [auth.tenantId, input.projectId, input.heldOn, input.topic, input.notes, auth.userId]);
    await audit(db, auth, { action: 'create', entityId: t.id, summary: `Started a toolbox talk on ${project.name}: ${input.topic}` });
    return t.id;
  });
  return get(auth, id);
}

// Locks a talk that can still change
async function lockOpen(db, auth, id) {
  const t = await find(db, auth, id, 'FOR UPDATE OF t');
  if (t.finishedAt) throw businessRule('TALK_FINISHED', 'This talk is finished, so it cannot change any more.');
  if (t.projectStatus === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  return t;
}

// People sign for what they heard, so the text is fixed after the first signature
export async function update(auth, id, input) {
  checkDay(input);
  await withTransaction(async (db) => {
    const t = await lockOpen(db, auth, id);
    if (t.signed) throw businessRule('TALK_SIGNED', 'Someone already signed this talk. Remove the signatures first to change it.');
    await db.query('UPDATE toolbox_talks SET held_on = $2, topic = $3, notes = $4 WHERE id = $1', [id, input.heldOn, input.topic, input.notes]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed a toolbox talk on ${t.projectName}: ${input.topic}` });
  });
  return get(auth, id);
}

export async function addAttendee(auth, id, input) {
  await withTransaction(async (db) => {
    const t = await lockOpen(db, auth, id);
    if (t.signed >= MAX_ATTENDEES) throw businessRule('TOO_MANY_ATTENDEES', `A talk can have up to ${MAX_ATTENDEES} people.`);
    let { name, company } = input;
    if (input.userId) {
      // Our own people: the name comes from their account
      const { rows: [u] } = await db.query(
        `SELECT u.full_name AS name FROM users u JOIN memberships m ON m.user_id = u.id AND m.tenant_id = $1 AND m.status = 'active' AND m.role <> 'client' WHERE u.id = $2`, [auth.tenantId, input.userId]);
      if (!u) throw errors.validation({ userId: 'Choose a person from the list' });
      ({ name } = u);
      company = null;
    }
    const { rowCount } = await db.query(
      `INSERT INTO toolbox_attendees (talk_id, user_id, name, company, signature) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (talk_id, user_id) WHERE user_id IS NOT NULL DO NOTHING`, [id, input.userId, name, company, input.signature]);
    if (!rowCount) throw businessRule('ALREADY_SIGNED', `${name} already signed this talk.`);
    await audit(db, auth, { action: 'update', entityId: id, summary: `${name} signed the toolbox talk ${t.topic}` });
  });
  return get(auth, id);
}

export async function removeAttendee(auth, id, attendeeId) {
  await withTransaction(async (db) => {
    const t = await lockOpen(db, auth, id);
    const { rows: [a] } = await db.query('DELETE FROM toolbox_attendees WHERE talk_id = $1 AND id = $2 RETURNING name', [id, attendeeId]);
    if (!a) throw errors.notFound('Signature');
    await audit(db, auth, { action: 'update', entityId: id, summary: `Removed the signature of ${a.name} from the toolbox talk ${t.topic}` });
  });
  return get(auth, id);
}

export async function finish(auth, id) {
  await withTransaction(async (db) => {
    const t = await lockOpen(db, auth, id);
    if (!t.signed) throw businessRule('SIGNATURE_MISSING', 'At least one person has to sign first.');
    if (!(await listReceipts(db, auth.tenantId, TYPE, id)).length) throw businessRule('PHOTO_MISSING', 'Add a photo of the talk first.');
    await db.query('UPDATE toolbox_talks SET finished_at = now() WHERE id = $1', [id]);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Finished a toolbox talk on ${t.projectName}: ${t.topic}`, after: { people: t.signed } });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  const paths = await withTransaction(async (db) => {
    const t = await lockOpen(db, auth, id);
    const files = await deleteReceipts(db, auth.tenantId, TYPE, id);
    await db.query('DELETE FROM toolbox_talks WHERE id = $1', [id]);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted an unfinished toolbox talk on ${t.projectName}: ${t.topic}` });
    return files;
  });
  if (paths.length) await storage.remove(paths);
}

export const photos = receiptsFor({ entityType: TYPE, lockDraft: lockOpen, get, audit, noun: 'photo', shared: true });
