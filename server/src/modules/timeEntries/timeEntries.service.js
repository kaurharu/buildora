// Clock in and out (F1, 3.4). Clocking in needs a position inside the site's area. Clocking out always works,
// so nobody is stuck on the clock, but an entry that ended somewhere else says so.
import { query, withTransaction } from '../../db/pool.js';
import { addDays, todayLocal, weekStart } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { MAX_ACCURACY_M, distanceM, isInside } from '../../lib/geo.js';

const RECENT_DAYS = 14;

export const SELECT = `
  SELECT t.id, t.project_id AS "projectId", p.name AS "projectName", t.work_date AS "workDate",
         t.clocked_in_at AS "clockedInAt", t.clocked_out_at AS "clockedOutAt", t.break_minutes AS "breakMinutes",
         t.out_on_site AS "outOnSite", ib.full_name AS "inBy", t.in_reason AS "inReason", ob.full_name AS "outBy", t.out_reason AS "outReason",
         eb.full_name AS "editedBy", t.edit_reason AS "editReason", t.approved_at IS NOT NULL AS approved,
         t.in_sent_at AS "inSentAt", t.out_sent_at AS "outSentAt",
         floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes AS "workedMinutes"
    FROM time_entries t
    JOIN projects p ON p.id = t.project_id
    LEFT JOIN users ib ON ib.id = t.in_by
    LEFT JOIN users ob ON ob.id = t.out_by
    LEFT JOIN users eb ON eb.id = t.edited_by`;

// Projects the worker is on right now that still have work going on
const MY_SITES = `
  FROM projects p JOIN project_assignments pa ON pa.project_id = p.id AND pa.user_id = $2 AND pa.role_on_project <> 'client' AND pa.status = 'active'
 WHERE p.tenant_id = $1 AND p.status IN ('planned', 'in_progress')`;

const hasPin = (p) => p.latitude !== null;

export async function mine(auth) {
  const today = todayLocal();
  const [{ rows: sites }, { rows: entries }] = await Promise.all([
    query(`SELECT p.id, p.name, p.suburb, p.latitude IS NOT NULL AS "hasLocation" ${MY_SITES} ORDER BY p.name, p.id`, [auth.tenantId, auth.userId]),
    query(
      `${SELECT} WHERE t.tenant_id = $1 AND t.user_id = $2 AND (t.clocked_out_at IS NULL OR t.work_date > $3) ORDER BY t.clocked_in_at DESC`,
      [auth.tenantId, auth.userId, addDays(today, -RECENT_DAYS)],
    ),
  ]);
  const done = entries.filter((e) => e.clockedOutAt);
  const monday = weekStart(today);
  return {
    open: entries.find((e) => !e.clockedOutAt) || null,
    sites,
    entries: done,
    weekMinutes: done.filter((e) => e.workDate >= monday).reduce((sum, e) => sum + e.workedMinutes, 0),
  };
}

const metres = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

// A tap that waited longer than this for internet is marked, so the office can see it
const LATE_S = 60;
// Sending takes a moment, so times that waited can be off by a few seconds. Up to this much is not a contradiction.
const SLACK_MS = 2 * 60 * 1000;

// One person's taps are handled one after the other. Answers with the moment of the tap.
async function startTap(db, auth, secondsAgo) {
  await db.query('SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = $2 FOR UPDATE', [auth.tenantId, auth.userId]);
  const { rows: [{ at }] } = await db.query('SELECT clock_timestamp() - make_interval(secs => $1) AS at', [secondsAgo]);
  return at;
}
async function isDone(db, auth, column, requestId) {
  if (!requestId) return false;
  const { rowCount } = await db.query(`SELECT 1 FROM time_entries WHERE tenant_id = $1 AND user_id = $2 AND ${column} = $3`, [auth.tenantId, auth.userId, requestId]);
  return rowCount > 0;
}
const later = (a, b) => (a > b ? a : b);

function checkPlace(site, location) {
  if (!hasPin(site)) {
    throw businessRule('SITE_HAS_NO_LOCATION', `${site.name} has no place on the map yet. Ask the office to set it in the project's details.`);
  }
  if (location.accuracy > MAX_ACCURACY_M) {
    throw businessRule('LOCATION_NOT_EXACT', `Your location is only known to within ${metres(Math.round(location.accuracy))}. Turn on Wi-Fi and precise location, step outside and try again.`);
  }
  const distance = distanceM(site, location);
  if (!isInside(distance, site.geofence_m, location.accuracy)) {
    throw businessRule('OUTSIDE_SITE', `You are ${metres(distance)} from ${site.name}. Clock in when you are within ${metres(site.geofence_m)}.`);
  }
  return distance;
}

export async function clockIn(auth, { projectId, location, requestId, secondsAgo }) {
  await withTransaction(async (db) => {
    const tapped = await startTap(db, auth, secondsAgo);
    if (await isDone(db, auth, 'in_request_id', requestId)) return;
    const { rows: [site] } = await db.query(
      `SELECT p.name, p.latitude::float8 AS latitude, p.longitude::float8 AS longitude, p.geofence_m ${MY_SITES} AND p.id = $3`,
      [auth.tenantId, auth.userId, projectId],
    );
    if (!site) throw errors.notFound('Site');
    const distance = checkPlace(site, location);
    const { rows: [last] } = await db.query(
      `SELECT bool_or(clocked_out_at IS NULL) AS open, max(clocked_out_at) AS "until" FROM time_entries WHERE tenant_id = $1 AND user_id = $2`,
      [auth.tenantId, auth.userId],
    );
    if (last.open) throw conflict('ALREADY_CLOCKED_IN', 'You are already clocked in. Clock out first.');
    if (last.until - tapped > SLACK_MS) throw conflict('HOURS_OVERLAP', 'You already have hours at this time. Ask the office to check them.');
    const at = later(tapped, last.until);
    // A supervisor can clock the same person in at this very moment, so the unique index is the final judge
    const { rowCount } = await db.query(
      `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, in_distance_m, in_request_id, in_sent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $8 THEN now() END)
       ON CONFLICT (tenant_id, user_id) WHERE clocked_out_at IS NULL DO NOTHING`,
      [auth.tenantId, projectId, auth.userId, todayLocal(at), at, distance, requestId, secondsAgo > LATE_S],
    );
    if (!rowCount) throw conflict('ALREADY_CLOCKED_IN', 'You are already clocked in. Clock out first.');
  });
  return mine(auth);
}

export async function clockOut(auth, { breakMinutes, location, requestId, secondsAgo }) {
  await withTransaction(async (db) => {
    const tapped = await startTap(db, auth, secondsAgo);
    if (await isDone(db, auth, 'out_request_id', requestId)) return;
    const { rows: [open] } = await db.query(
      `SELECT t.id, t.clocked_in_at, p.latitude::float8 AS latitude, p.longitude::float8 AS longitude, p.geofence_m
         FROM time_entries t JOIN projects p ON p.id = t.project_id
        WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.clocked_out_at IS NULL FOR UPDATE OF t`,
      [auth.tenantId, auth.userId],
    );
    if (!open || open.clocked_in_at - tapped > SLACK_MS) throw conflict('NOT_CLOCKED_IN', secondsAgo > LATE_S ? 'You were not clocked in at this time.' : 'You are not clocked in.');
    const at = later(tapped, open.clocked_in_at);
    if (breakMinutes > 0 && breakMinutes * 60_000 >= at - open.clocked_in_at) {
      throw errors.validation({ breakMinutes: 'Your break cannot be longer than the time you were on site.' });
    }
    const known = location && hasPin(open) && location.accuracy <= MAX_ACCURACY_M;
    const distance = known ? distanceM(open, location) : null;
    await db.query(
      `UPDATE time_entries SET clocked_out_at = $3, break_minutes = $4, out_distance_m = $5, out_on_site = $6, out_request_id = $7,
              out_sent_at = CASE WHEN $8 THEN now() END
        WHERE tenant_id = $1 AND id = $2`,
      [auth.tenantId, open.id, at, breakMinutes, distance, known ? isInside(distance, open.geofence_m, location.accuracy) : null, requestId, secondsAgo > LATE_S],
    );
  });
  return mine(auth);
}
