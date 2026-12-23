// Bookings of assets (G1): which project has a machine on which days. The database refuses double bookings.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { addDays, dayText, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';
import { findAsset } from './assets.repository.js';
import { assetNumberText } from './assets.service.js';

const OPEN_PROJECT = `status IN ('planned', 'in_progress')`;
const BOOKING = `b.id, b.asset_id AS "assetId", b.project_id AS "projectId", p.name AS "projectName",
  b.first_day AS "firstDay", b.last_day AS "lastDay", b.note, u.full_name AS "bookedBy"`;
const FROM = 'FROM asset_bookings b JOIN projects p ON p.id = b.project_id JOIN users u ON u.id = b.created_by';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'asset', ...entry });
const label = (asset) => `${assetNumberText(asset.asset_number)} ${asset.name}`;

// Bookings of one machine from today on, and the projects it can be booked for
export async function forAsset(auth, assetId) {
  if (!(await findAsset(auth.tenantId, assetId))) throw errors.notFound('Asset');
  const today = todayLocal();
  const [{ rows: bookings }, { rows: projects }] = await Promise.all([
    query(`SELECT ${BOOKING} ${FROM} WHERE b.tenant_id = $1 AND b.asset_id = $2 AND b.last_day >= $3 ORDER BY b.first_day`, [auth.tenantId, assetId, today]),
    query(`SELECT id, name FROM projects WHERE tenant_id = $1 AND ${OPEN_PROJECT} ORDER BY name, id`, [auth.tenantId]),
  ]);
  return { today, bookings, projects };
}

// Every active machine with its bookings in one week
export async function week(auth, weekStart) {
  const [{ rows: assets }, { rows: bookings }] = await Promise.all([
    query(`SELECT id, asset_number, name FROM assets WHERE tenant_id = $1 AND status = 'active' ORDER BY asset_number`, [auth.tenantId]),
    query(`SELECT ${BOOKING} ${FROM} WHERE b.tenant_id = $1 AND b.last_day >= $2 AND b.first_day <= $3 ORDER BY b.first_day`,
      [auth.tenantId, weekStart, addDays(weekStart, 6)]),
  ]);
  return { weekStart, today: todayLocal(), assets: assets.map((a) => ({ id: a.id, number: assetNumberText(a.asset_number), name: a.name })), bookings };
}

async function whoHasIt(auth, assetId, { firstDay, lastDay }) {
  const { rows } = await query(
    `SELECT ${BOOKING} ${FROM} WHERE b.tenant_id = $1 AND b.asset_id = $2 AND b.first_day <= $4 AND b.last_day >= $3 ORDER BY b.first_day LIMIT 1`,
    [auth.tenantId, assetId, firstDay, lastDay],
  );
  return rows[0];
}

export async function book(auth, assetId, input) {
  const { projectId, firstDay, lastDay, note } = input;
  const today = todayLocal();
  if (firstDay < today) throw errors.validation({ firstDay: 'Choose a day from today on' });
  if (lastDay > addDays(today, 730)) throw errors.validation({ lastDay: 'Choose a day in the next two years' });
  try {
    await withTransaction(async (db) => {
      const asset = await findAsset(auth.tenantId, assetId, db, { lock: true });
      if (!asset) throw errors.notFound('Asset');
      if (asset.status !== 'active') throw businessRule('ASSET_ARCHIVED', 'This asset is archived. Restore it before you book it.');
      const { rows: [project] } = await db.query(`SELECT name FROM projects WHERE tenant_id = $1 AND id = $2 AND ${OPEN_PROJECT}`, [auth.tenantId, projectId]);
      if (!project) throw errors.validation({ projectId: 'Choose a project that is still open' });
      await db.query(
        'INSERT INTO asset_bookings (tenant_id, asset_id, project_id, first_day, last_day, note, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [auth.tenantId, assetId, projectId, firstDay, lastDay, note, auth.userId],
      );
      const { rows: supervisors } = await db.query(
        `SELECT user_id FROM project_assignments WHERE tenant_id = $1 AND project_id = $2 AND role_on_project = 'supervisor' AND status = 'active'`, [auth.tenantId, projectId]);
      await notify(db, { tenantId: auth.tenantId, userIds: supervisors.map((s) => s.user_id), kind: 'equipment', title: `${label(asset)} is booked for ${project.name}`,
        body: `From ${dayText(firstDay)} to ${dayText(lastDay)}`, link: '/equipment' });
      await audit(db, auth, { action: 'create', entityId: assetId, summary: `Booked ${label(asset)} for ${project.name} from ${firstDay} to ${lastDay}`, after: input });
    });
  } catch (err) {
    if (err.code !== '23P01') throw err; // 23P01: the "no overlap" rule of the table said no
    const other = await whoHasIt(auth, assetId, input);
    throw conflict('ALREADY_BOOKED', other
      ? `Already booked for ${other.projectName} from ${dayText(other.firstDay)} to ${dayText(other.lastDay)}.`
      : 'Someone else changed the bookings just now. Please try again.');
  }
  return forAsset(auth, assetId);
}

// A booking that has not started before today disappears. One that is running ends today, so its history stays.
export async function cancel(auth, bookingId) {
  const { rows: [found] } = await query('SELECT asset_id FROM asset_bookings WHERE tenant_id = $1 AND id = $2', [auth.tenantId, bookingId]);
  if (!found) throw errors.notFound('Booking');
  await withTransaction(async (db) => {
    const asset = await findAsset(auth.tenantId, found.asset_id, db, { lock: true });
    const { rows: [b] } = await db.query(`SELECT ${BOOKING} ${FROM} WHERE b.id = $1`, [bookingId]);
    if (!b) throw errors.notFound('Booking');
    const today = todayLocal();
    if (b.lastDay < today) throw businessRule('BOOKING_PAST', 'This booking is over, so it stays as it was.');
    const { rows: [out] } = await db.query(
      `SELECT id FROM asset_checkouts WHERE asset_id = $1 AND project_id = $2 AND status IN ('preparing', 'out')`, [b.assetId, b.projectId]);
    if (out && b.firstDay <= today) throw businessRule('ASSET_OUT', 'This machine is checked out for this project. Check it in first.');
    if (b.firstDay >= today) {
      await db.query('DELETE FROM asset_bookings WHERE id = $1', [bookingId]);
      await audit(db, auth, { action: 'delete', entityId: b.assetId, summary: `Cancelled the booking of ${label(asset)} for ${b.projectName}`, before: { firstDay: b.firstDay, lastDay: b.lastDay } });
    } else if (b.lastDay > today) {
      await db.query('UPDATE asset_bookings SET last_day = $2 WHERE id = $1', [bookingId, today]);
      await audit(db, auth, { action: 'update', entityId: b.assetId, summary: `Ended the booking of ${label(asset)} for ${b.projectName} today`, before: { lastDay: b.lastDay }, after: { lastDay: today } });
    }
  });
  return forAsset(auth, found.asset_id);
}
