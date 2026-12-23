// Equipment on site (G2): checked out and in with photos of its condition. The office does it for every project,
// a supervisor for their own. Photos can only change before the step they belong to, so they stay good evidence.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { listReceipts, receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findProject } from '../projects/projects.repository.js';
import { findAsset } from './assets.repository.js';
import { assetNumberText } from './assets.service.js';
import { lateServices, mustHavePapers } from './checks.service.js';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'asset', ...entry });
const CONDITION = { good: 'Good', worn: 'Worn', damaged: 'Damaged' };

const SELECT = `
  SELECT c.id, c.asset_id AS "assetId", a.asset_number, a.name AS "assetName", c.project_id AS "projectId", p.name AS "projectName",
         c.due_back AS "dueBack", c.status, s.full_name AS "startedBy",
         c.out_at AS "outAt", o.full_name AS "outBy", c.out_condition AS "outCondition", c.out_note AS "outNote",
         c.in_at AS "inAt", i.full_name AS "inBy", c.in_condition AS "inCondition", c.in_note AS "inNote"
    FROM asset_checkouts c
    JOIN assets a ON a.id = c.asset_id JOIN projects p ON p.id = c.project_id JOIN users s ON s.id = c.started_by
    LEFT JOIN users o ON o.id = c.out_by LEFT JOIN users i ON i.id = c.in_by
   WHERE c.tenant_id = $1`;
// $2 is the supervisor, or null for the office
const mine = (project) => `($2::uuid IS NULL OR EXISTS (SELECT 1 FROM project_assignments pa
  WHERE pa.project_id = ${project} AND pa.user_id = $2 AND pa.role_on_project = 'supervisor' AND pa.status = 'active'))`;
const supervisorId = (auth) => (auth.role === 'supervisor' ? auth.userId : null);

const view = ({ asset_number: n, ...c }) => ({ ...c, assetNumber: assetNumberText(n), overdue: c.status === 'out' && c.dueBack < todayLocal() });
const label = (c) => `${assetNumberText(c.asset_number)} ${c.assetName}`;

// What is booked for my projects today and can go out, what is out, and what came back lately
export async function list(auth) {
  const who = [auth.tenantId, supervisorId(auth)];
  const [{ rows: ready }, { rows: out }, { rows: back }] = await Promise.all([
    query(
      `SELECT b.asset_id AS "assetId", a.asset_number, a.name AS "assetName", b.project_id AS "projectId", p.name AS "projectName", b.last_day AS "lastDay"
         FROM asset_bookings b JOIN assets a ON a.id = b.asset_id JOIN projects p ON p.id = b.project_id
        WHERE b.tenant_id = $1 AND ${mine('b.project_id')} AND $3::date BETWEEN b.first_day AND b.last_day AND p.status <> 'closed'
          AND NOT EXISTS (SELECT 1 FROM asset_checkouts c WHERE c.asset_id = b.asset_id AND c.status IN ('preparing', 'out'))
        ORDER BY a.asset_number`, [...who, todayLocal()]),
    query(`${SELECT} AND ${mine('c.project_id')} AND c.status IN ('preparing', 'out') ORDER BY c.due_back, a.asset_number`, who),
    query(`${SELECT} AND ${mine('c.project_id')} AND c.status = 'back' ORDER BY c.in_at DESC LIMIT 20`, who),
  ]);
  return { ready: ready.map(({ asset_number: n, ...r }) => ({ ...r, assetNumber: assetNumberText(n) })), out: out.map(view), back: back.map(view) };
}

// Every time a machine was out, for the office
export async function forAsset(auth, assetId) {
  if (!(await findAsset(auth.tenantId, assetId))) throw errors.notFound('Asset');
  const { rows } = await query(`${SELECT} AND c.asset_id = $2 AND c.status <> 'cancelled' ORDER BY c.created_at DESC LIMIT 50`, [auth.tenantId, assetId]);
  return { items: rows.map(view) };
}

async function find(db, auth, id, lock = '') {
  const { rows: [c] } = await db.query(`${SELECT} AND ${mine('c.project_id')} AND c.id = $3 ${lock}`, [auth.tenantId, supervisorId(auth), id]);
  if (!c) throw errors.notFound('Check-out');
  return c;
}

export async function get(auth, id) {
  const c = await find({ query }, auth, id);
  const [outPhotos, inPhotos] = await Promise.all([receiptViews(auth.tenantId, 'asset_out', id), receiptViews(auth.tenantId, 'asset_in', id)]);
  return { ...view(c), outPhotos, inPhotos, lateServices: c.status === 'preparing' ? await lateServices(c.assetId) : [] };
}

export async function start(auth, { assetId, projectId }) {
  if (!(await findProject(auth, projectId))) throw errors.validation({ projectId: 'Choose one of your projects' });
  try {
    const id = await withTransaction(async (db) => {
      const asset = await findAsset(auth.tenantId, assetId, db, { lock: true });
      if (!asset) throw errors.notFound('Asset');
      const { rows: [booking] } = await db.query(
        'SELECT last_day FROM asset_bookings WHERE tenant_id = $1 AND asset_id = $2 AND project_id = $3 AND $4::date BETWEEN first_day AND last_day',
        [auth.tenantId, assetId, projectId, todayLocal()]);
      if (!booking) throw businessRule('NOT_BOOKED', 'This machine is not booked for this project today. The office has to book it first.');
      await mustHavePapers(db, assetId);
      const { rows: [c] } = await db.query(
        'INSERT INTO asset_checkouts (tenant_id, asset_id, project_id, due_back, started_by) VALUES ($1, $2, $3, $4, $5) RETURNING id',
        [auth.tenantId, assetId, projectId, booking.last_day, auth.userId]);
      return c.id;
    });
    return await get(auth, id);
  } catch (err) {
    if (err.code !== '23505' || err.constraint !== 'asset_checkouts_one_out_uq') throw err;
    throw conflict('ALREADY_OUT', 'This machine is still checked out. It has to come back first.');
  }
}

async function lockIn(db, auth, id, status, message) {
  const c = await find(db, auth, id, 'FOR UPDATE OF c');
  if (c.status !== status) throw conflict('CHECKOUT_CHANGED', message);
  return c;
}
const lockPreparing = (db, auth, id) => lockIn(db, auth, id, 'preparing', 'This machine has already left, so these photos stay as they are.');
const lockOut = (db, auth, id) => lockIn(db, auth, id, 'out', 'This machine is not checked out now. Refresh the page.');

async function needPhoto(db, auth, type, id) {
  if (!(await listReceipts(db, auth.tenantId, type, id)).length) throw businessRule('PHOTO_MISSING', 'Add at least one photo of its condition first.');
}

export async function checkOut(auth, id, { condition, note }) {
  await withTransaction(async (db) => {
    const c = await lockPreparing(db, auth, id);
    await mustHavePapers(db, c.assetId);
    await needPhoto(db, auth, 'asset_out', id);
    await db.query(`UPDATE asset_checkouts SET status = 'out', out_at = now(), out_by = $2, out_condition = $3, out_note = $4 WHERE id = $1`, [id, auth.userId, condition, note]);
    await audit(db, auth, { action: 'update', entityId: c.assetId, summary: `Checked out ${label(c)} to ${c.projectName}`, after: { condition: CONDITION[condition], note } });
  });
  return get(auth, id);
}

export async function checkIn(auth, id, { condition, note }) {
  await withTransaction(async (db) => {
    const c = await lockOut(db, auth, id);
    await needPhoto(db, auth, 'asset_in', id);
    await db.query(`UPDATE asset_checkouts SET status = 'back', in_at = now(), in_by = $2, in_condition = $3, in_note = $4 WHERE id = $1`, [id, auth.userId, condition, note]);
    await audit(db, auth, { action: 'update', entityId: c.assetId, summary: `Checked in ${label(c)} from ${c.projectName}`,
      before: { condition: CONDITION[c.outCondition] }, after: { condition: CONDITION[condition], note } });
    await notify(db, { tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId, 'assets'), exceptUserId: auth.userId, kind: 'equipment',
      title: condition === 'damaged' ? `${label(c)} came back damaged` : `${label(c)} is back`, body: note ?? `From ${c.projectName}`, link: `/equipment/${id}` });
  });
  return get(auth, id);
}

// It never left, for example because it did not start
export async function cancel(auth, id) {
  await withTransaction(async (db) => {
    await lockPreparing(db, auth, id);
    await db.query(`UPDATE asset_checkouts SET status = 'cancelled' WHERE id = $1`, [id]);
  });
}

// The log of a machine belongs to the machine, not to one check-out
const photoAudit = async (db, auth, entry) => {
  const { rows: [c] } = await db.query('SELECT asset_id FROM asset_checkouts WHERE id = $1', [entry.entityId]);
  return audit(db, auth, { ...entry, entityId: c.asset_id });
};
export const outPhotos = receiptsFor({ entityType: 'asset_out', lockDraft: lockPreparing, get, audit: photoAudit, noun: 'photo', shared: true });
export const inPhotos = receiptsFor({ entityType: 'asset_in', lockDraft: lockOut, get, audit: photoAudit, noun: 'photo', shared: true });
