// Clock in and out (F1, 3.4). Clocking in needs a position inside the site's area. Clocking out always works,
// so nobody is stuck on the clock, but an entry that ended somewhere else says so.
import { query } from '../../db/pool.js';
import { addDays, todayLocal } from '../../lib/dates.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { MAX_ACCURACY_M, distanceM, isInside } from '../../lib/geo.js';

const RECENT_DAYS = 14;

export const SELECT = `
  SELECT t.id, t.project_id AS "projectId", p.name AS "projectName", t.work_date AS "workDate",
         t.clocked_in_at AS "clockedInAt", t.clocked_out_at AS "clockedOutAt", t.break_minutes AS "breakMinutes",
         t.out_on_site AS "outOnSite", ib.full_name AS "inBy", t.in_reason AS "inReason", ob.full_name AS "outBy", t.out_reason AS "outReason",
         floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes AS "workedMinutes"
    FROM time_entries t
    JOIN projects p ON p.id = t.project_id
    LEFT JOIN users ib ON ib.id = t.in_by
    LEFT JOIN users ob ON ob.id = t.out_by`;

// Projects the worker is on right now that still have work going on
const MY_SITES = `
  FROM projects p JOIN project_assignments pa ON pa.project_id = p.id AND pa.user_id = $2 AND pa.status = 'active'
 WHERE p.tenant_id = $1 AND p.status IN ('planned', 'in_progress')`;

// Monday of the week that a day is in
function weekStart(date) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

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

export async function clockIn(auth, { projectId, location }) {
  const { rows: [site] } = await query(
    `SELECT p.name, p.latitude::float8 AS latitude, p.longitude::float8 AS longitude, p.geofence_m ${MY_SITES} AND p.id = $3`,
    [auth.tenantId, auth.userId, projectId],
  );
  if (!site) throw errors.notFound('Site');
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
  // The unique index is the final judge, so a double tap cannot start two entries
  const { rowCount } = await query(
    `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, in_distance_m) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (tenant_id, user_id) WHERE clocked_out_at IS NULL DO NOTHING`,
    [auth.tenantId, projectId, auth.userId, todayLocal(), distance],
  );
  if (!rowCount) throw conflict('ALREADY_CLOCKED_IN', 'You are already clocked in. Clock out first.');
  return mine(auth);
}

export async function clockOut(auth, { breakMinutes, location }) {
  const { rows: [open] } = await query(
    `SELECT t.id, p.latitude::float8 AS latitude, p.longitude::float8 AS longitude, p.geofence_m,
            extract(epoch FROM now() - t.clocked_in_at)::float8 / 60 AS minutes
       FROM time_entries t JOIN projects p ON p.id = t.project_id
      WHERE t.tenant_id = $1 AND t.user_id = $2 AND t.clocked_out_at IS NULL`,
    [auth.tenantId, auth.userId],
  );
  const notClockedIn = () => conflict('NOT_CLOCKED_IN', 'You are not clocked in.');
  if (!open) throw notClockedIn();
  if (breakMinutes > 0 && breakMinutes >= open.minutes) {
    throw errors.validation({ breakMinutes: 'Your break cannot be longer than the time you were on site.' });
  }
  const known = location && hasPin(open) && location.accuracy <= MAX_ACCURACY_M;
  const distance = known ? distanceM(open, location) : null;
  const { rowCount } = await query(
    `UPDATE time_entries SET clocked_out_at = now(), break_minutes = $3, out_distance_m = $4, out_on_site = $5
      WHERE tenant_id = $1 AND id = $2 AND clocked_out_at IS NULL`,
    [auth.tenantId, open.id, breakMinutes, distance, known ? isInside(distance, open.geofence_m, location.accuracy) : null],
  );
  if (!rowCount) throw notClockedIn();
  return mine(auth);
}
