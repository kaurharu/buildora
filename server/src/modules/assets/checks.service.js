// Services and papers of assets (G3): what is due when, what was done, and who has to hear about it.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { receiptsFor, receiptViews } from '../expenses/receipts.service.js';
import { findAsset } from './assets.repository.js';
import { assetNumberText } from './assets.service.js';

const SOON = 14;
const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'asset', ...entry });

// PostgreSQL adds the months, so 31 January plus one month is the last day of February.
// A service counts from the day it is done, a paper from its last valid day.
const SELECT = `
  SELECT k.id, k.asset_id AS "assetId", a.asset_number, a.name AS "assetName", k.kind, k.title, k.due_on AS "dueOn", k.repeat_months AS "repeatMonths",
         ((CASE WHEN k.kind = 'paper' THEN greatest(k.due_on, $2::date) ELSE $2::date END) + make_interval(months => k.repeat_months))::date AS "suggestedNext"
    FROM asset_checks k JOIN assets a ON a.id = k.asset_id
   WHERE k.tenant_id = $1 AND k.removed_at IS NULL`;

function view({ asset_number: n, ...k }) {
  const today = todayLocal();
  const state = k.dueOn < today ? 'late' : k.dueOn <= addDays(today, SOON) ? 'soon' : 'ok';
  return { ...k, assetNumber: assetNumberText(n), state };
}
const label = (k) => `${k.title} of ${assetNumberText(k.asset_number)} ${k.assetName}`;

// Everything of the active assets, the most urgent first
export async function list(auth) {
  const { rows } = await query(`${SELECT} AND a.status = 'active' ORDER BY k.due_on, a.asset_number, k.id LIMIT 500`, [auth.tenantId, todayLocal()]);
  return { items: rows.map(view) };
}

export async function forAsset(auth, assetId) {
  if (!(await findAsset(auth.tenantId, assetId))) throw errors.notFound('Asset');
  const { rows } = await query(`${SELECT} AND k.asset_id = $3 ORDER BY k.due_on, k.id`, [auth.tenantId, todayLocal(), assetId]);
  return { items: rows.map(view) };
}

async function find(db, auth, id, lock = '') {
  const { rows: [k] } = await db.query(`${SELECT} AND k.id = $3 ${lock}`, [auth.tenantId, todayLocal(), id]);
  if (!k) throw errors.notFound('Service or paper');
  return k;
}
const lockCheck = (db, auth, id) => find(db, auth, id, 'FOR UPDATE OF k');

export async function get(auth, id) {
  const k = await find({ query }, auth, id);
  const [{ rows: log }, files] = await Promise.all([
    query(
      `SELECT l.id, l.due_on AS "dueOn", l.done_on AS "doneOn", l.note, u.full_name AS "doneBy"
         FROM asset_check_log l JOIN users u ON u.id = l.done_by WHERE l.check_id = $1 ORDER BY l.done_on DESC, l.created_at DESC LIMIT 100`, [id]),
    receiptViews(auth.tenantId, 'asset_check', id),
  ]);
  return { ...view(k), log, files };
}

export async function create(auth, assetId, input) {
  const id = await withTransaction(async (db) => {
    if (!(await findAsset(auth.tenantId, assetId, db, { lock: true }))) throw errors.notFound('Asset');
    const { rows: [k] } = await db.query(
      'INSERT INTO asset_checks (tenant_id, asset_id, kind, title, due_on, repeat_months, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [auth.tenantId, assetId, input.kind, input.title, input.dueOn, input.repeatMonths, auth.userId]);
    await audit(db, auth, { action: 'update', entityId: assetId, summary: `Added ${label(await find(db, auth, k.id))}`, after: input });
    return k.id;
  });
  return get(auth, id);
}

// Runs one change on a locked service or paper
async function change(auth, id, work) {
  await withTransaction(async (db) => work(db, await lockCheck(db, auth, id)));
}

export async function update(auth, id, input) {
  await change(auth, id, async (db, k) => {
    await db.query('UPDATE asset_checks SET title = $2, due_on = $3, repeat_months = $4 WHERE id = $1', [id, input.title, input.dueOn, input.repeatMonths]);
    await audit(db, auth, { action: 'update', entityId: k.assetId, summary: `Changed ${label(k)}`,
      before: { title: k.title, dueOn: k.dueOn, repeatMonths: k.repeatMonths }, after: input });
  });
  return get(auth, id);
}

export async function done(auth, id, { doneOn, nextDue, note }) {
  if (doneOn > todayLocal()) throw errors.validation({ doneOn: 'This day has not come yet' });
  await change(auth, id, async (db, k) => {
    await db.query('INSERT INTO asset_check_log (check_id, due_on, done_on, note, done_by) VALUES ($1, $2, $3, $4, $5)', [id, k.dueOn, doneOn, note, auth.userId]);
    await db.query('UPDATE asset_checks SET due_on = $2 WHERE id = $1', [id, nextDue]);
    await audit(db, auth, { action: 'update', entityId: k.assetId, summary: `${k.kind === 'paper' ? 'Renewed' : 'Did'} ${label(k)}`, before: { dueOn: k.dueOn }, after: { doneOn, dueOn: nextDue, note } });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await change(auth, id, async (db, k) => {
    await db.query('UPDATE asset_checks SET removed_at = now() WHERE id = $1', [id]);
    await audit(db, auth, { action: 'update', entityId: k.assetId, summary: `Removed ${label(k)}` });
  });
}

export const files = receiptsFor({
  entityType: 'asset_check', lockDraft: lockCheck, get, noun: 'file', shared: true,
  audit: async (db, auth, entry) => audit(db, auth, { ...entry, entityId: (await find(db, auth, entry.entityId)).assetId }),
});

const late = (db, assetId, kind) => db.query('SELECT title, due_on FROM asset_checks WHERE asset_id = $1 AND kind = $2 AND due_on < $3 AND removed_at IS NULL ORDER BY due_on', [assetId, kind, todayLocal()]);

// Nothing goes on site with a paper that has ended
export async function mustHavePapers(db, assetId) {
  const { rows: [paper] } = await late(db, assetId, 'paper');
  if (paper) throw businessRule('PAPER_EXPIRED', `${paper.title} ended on ${dayText(paper.due_on)}. The office has to renew it before this machine can go out.`);
}
// A late service does not stop the work, but people should know
export const lateServices = async (assetId) => (await late({ query }, assetId, 'service')).rows.map((r) => ({ title: r.title, dueOn: r.due_on }));

// Tells the office 14 days before, and again when the day has passed. The UPDATE claims each one first,
// so running this twice, or on two servers at once, never tells anyone twice.
export async function giveReminders({ today, tenantId = null }) {
  let given = 0;
  for (const [column, when] of [['told_late_for', 'k.due_on < $1::date'], ['told_soon_for', 'k.due_on BETWEEN $1::date AND $1::date + $3::int']]) {
    given += await withTransaction(async (db) => {
      const { rows } = await db.query(
        `UPDATE asset_checks k SET ${column} = k.due_on
           FROM assets a, tenants t
          WHERE a.id = k.asset_id AND a.status = 'active' AND t.id = k.tenant_id AND t.status = 'active' AND k.removed_at IS NULL
            AND ${when} AND k.${column} IS DISTINCT FROM k.due_on AND ($2::uuid IS NULL OR k.tenant_id = $2) AND $3::int > 0
          RETURNING k.id, k.tenant_id, k.kind, k.title, k.due_on, a.asset_number, a.name AS "assetName"`, [today, tenantId, SOON]);
      for (const k of rows) {
        const isLate = column === 'told_late_for';
        const text = k.kind === 'paper' ? (isLate ? 'has ended' : 'ends soon') : (isLate ? 'is late' : 'is due soon');
        await notify(db, { tenantId: k.tenant_id, userIds: await officeIds(db, k.tenant_id, 'assets'), kind: 'equipment', title: `${label(k)} ${text}`, body: dayText(k.due_on), link: `/asset-checks/${k.id}` });
      }
      return rows.length;
    });
  }
  return given;
}
