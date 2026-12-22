// A supervisor's crew (3.4): who is on site today, and clocking a worker in or out for them.
// No GPS is asked for here, so every change needs a reason, is logged, and the worker is told.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { conflict, errors } from '../../lib/errors.js';
import { notify } from '../../lib/notify.js';

const ON_SITE = `EXISTS (SELECT 1 FROM project_assignments s WHERE s.project_id = p.id AND s.user_id = $2 AND s.role_on_project = 'supervisor' AND s.status = 'active')`;
const invalid = (field, message) => errors.validation({ [field]: message });

// Every worker of my sites, plus anyone still on the clock there after leaving the team
export async function list(auth) {
  const today = todayLocal();
  const { rows } = await query(
    `SELECT p.id AS "projectId", p.name AS "projectName", p.suburb, u.id, u.full_name AS "fullName", u.phone,
            o.id AS "openId", o.clocked_in_at AS "openSince", o.work_date AS "openDate", o.project_id = p.id AS "openHere",
            COALESCE((SELECT sum(floor(extract(epoch FROM t.clocked_out_at - t.clocked_in_at) / 60)::int - t.break_minutes)::int
                        FROM time_entries t
                       WHERE t.tenant_id = $1 AND t.user_id = u.id AND t.project_id = p.id AND t.work_date = $3 AND t.clocked_out_at IS NOT NULL), 0) AS "doneMinutes",
            EXISTS (SELECT 1 FROM time_entries t
                     WHERE t.tenant_id = $1 AND t.user_id = u.id AND t.project_id = p.id AND t.work_date = $3
                       AND t.clocked_out_at IS NOT NULL) AS "hasDone",
            (SELECT to_char(min(r.starts_at), 'HH24:MI') FROM roster_shifts r
              WHERE r.tenant_id = $1 AND r.user_id = u.id AND r.project_id = p.id AND r.work_date = $3) AS "rosteredAt",
            EXISTS (SELECT 1 FROM time_entries t
                     WHERE t.tenant_id = $1 AND t.user_id = u.id AND t.project_id = p.id AND t.work_date = $3
                       AND t.clocked_out_at IS NOT NULL AND t.out_by IS NULL AND t.out_on_site IS NOT TRUE) AS "leftElsewhere"
       FROM projects p
       LEFT JOIN LATERAL (
         SELECT pa.user_id FROM project_assignments pa
           JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.role = 'employee' AND m.status = 'active'
          WHERE pa.project_id = p.id AND pa.role_on_project = 'worker' AND pa.status = 'active'
         UNION
         SELECT t.user_id FROM time_entries t JOIN memberships m ON m.user_id = t.user_id AND m.tenant_id = t.tenant_id AND m.role = 'employee'
          WHERE t.tenant_id = $1 AND t.project_id = p.id AND t.clocked_out_at IS NULL
       ) w ON true
       LEFT JOIN users u ON u.id = w.user_id
       LEFT JOIN time_entries o ON o.tenant_id = $1 AND o.user_id = u.id AND o.clocked_out_at IS NULL
      WHERE p.tenant_id = $1 AND ${ON_SITE} AND (p.status IN ('planned', 'in_progress') OR o.project_id = p.id)
      ORDER BY p.name, p.id, u.full_name, u.id`,
    [auth.tenantId, auth.userId, today],
  );
  const sites = new Map();
  for (const { projectId, projectName, suburb, openId, openSince, openDate, openHere, ...worker } of rows) {
    if (!sites.has(projectId)) sites.set(projectId, { id: projectId, name: projectName, suburb, workers: [] });
    if (!worker.id) continue; // a site with nobody on it yet
    // At another site: say only that, because this supervisor may not be allowed to see that project
    const open = openId && (openHere
      ? { here: true, id: openId, clockedInAt: openSince, workDate: openDate, forgotten: openDate < today }
      : { here: false });
    sites.get(projectId).workers.push({ ...worker, open: open || null });
  }
  return { date: today, sites: [...sites.values()] };
}

async function mySite(db, auth, projectId, extra = '') {
  const { rows: [site] } = await db.query(`SELECT p.id, p.name FROM projects p WHERE p.tenant_id = $1 AND p.id = $3 AND ${ON_SITE} ${extra}`,
    [auth.tenantId, auth.userId, projectId]);
  if (!site) throw errors.notFound('Site');
  return site;
}

const clock = (date) => new Intl.DateTimeFormat('en-AU', { timeZone: env.timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(date);

async function tellAndLog(db, auth, { action, entryId, userId, fullName, siteName, what, reason, before, after }) {
  await notify(db, { tenantId: auth.tenantId, userIds: [userId], kind: 'hours', title: `Your supervisor clocked you ${what}`, body: `${siteName}. Reason: ${reason}`, link: '/clock' });
  await recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action, entityType: 'time_entry', entityId: entryId,
    summary: `Clocked ${fullName} ${what} on ${siteName}: ${reason}`, before, after });
}

export async function clockIn(auth, { projectId, userId, arrivedAt, reason }) {
  const arrived = new Date(arrivedAt);
  if (arrived > new Date()) throw invalid('arrivedAt', 'This time has not come yet.');
  if (todayLocal(arrived) !== todayLocal()) throw invalid('arrivedAt', 'Choose a time today.');
  await withTransaction(async (db) => {
    const site = await mySite(db, auth, projectId, `AND p.status IN ('planned', 'in_progress')`);
    const { rows: [worker] } = await db.query(
      `SELECT u.full_name FROM project_assignments pa
         JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.role = 'employee' AND m.status = 'active'
         JOIN users u ON u.id = pa.user_id
        WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.user_id = $3 AND pa.role_on_project = 'worker' AND pa.status = 'active'
        FOR UPDATE OF m`,
      [auth.tenantId, projectId, userId],
    );
    if (!worker) throw errors.notFound('Worker');
    const { rowCount: overlaps } = await db.query(
      'SELECT 1 FROM time_entries WHERE tenant_id = $1 AND user_id = $2 AND clocked_out_at > $3 LIMIT 1', [auth.tenantId, userId, arrived]);
    if (overlaps) throw invalid('arrivedAt', 'They were already on the clock at this time. Choose a later time.');
    const { rows: [entry] } = await db.query(
      `INSERT INTO time_entries (tenant_id, project_id, user_id, work_date, clocked_in_at, in_by, in_reason) VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (tenant_id, user_id) WHERE clocked_out_at IS NULL DO NOTHING RETURNING id`,
      [auth.tenantId, projectId, userId, todayLocal(arrived), arrived, auth.userId, reason],
    );
    if (!entry) throw conflict('ALREADY_CLOCKED_IN', `${worker.full_name} is already clocked in.`);
    await tellAndLog(db, auth, { action: 'create', entryId: entry.id, userId, fullName: worker.full_name, siteName: site.name,
      what: `in at ${clock(arrived)}`, reason, after: { clockedInAt: arrived } });
  });
  return list(auth);
}

export async function clockOut(auth, entryId, { leftAt, breakMinutes, reason }) {
  const left = new Date(leftAt);
  if (left > new Date()) throw invalid('leftAt', 'This time has not come yet.');
  await withTransaction(async (db) => {
    const { rows: [entry] } = await db.query(
      `SELECT t.project_id, t.user_id, t.clocked_in_at, t.clocked_out_at, u.full_name
         FROM time_entries t JOIN users u ON u.id = t.user_id
         JOIN memberships m ON m.user_id = t.user_id AND m.tenant_id = t.tenant_id AND m.role = 'employee'
        WHERE t.tenant_id = $1 AND t.id = $2 FOR UPDATE OF t`,
      [auth.tenantId, entryId],
    );
    if (!entry) throw errors.notFound('Entry');
    const site = await mySite(db, auth, entry.project_id);
    if (entry.clocked_out_at) throw conflict('NOT_CLOCKED_IN', `${entry.full_name} is already clocked out.`);
    const minutes = (left - entry.clocked_in_at) / 60_000;
    if (minutes < 0) throw invalid('leftAt', `They arrived at ${clock(entry.clocked_in_at)}. Choose a later time.`);
    if (minutes > 24 * 60) throw invalid('leftAt', 'A visit is at most 24 hours. Check the day.');
    if (breakMinutes > 0 && breakMinutes >= minutes) throw invalid('breakMinutes', 'The break cannot be longer than the time on site.');
    await db.query(
      'UPDATE time_entries SET clocked_out_at = $3, break_minutes = $4, out_by = $5, out_reason = $6 WHERE tenant_id = $1 AND id = $2',
      [auth.tenantId, entryId, left, breakMinutes, auth.userId, reason],
    );
    await tellAndLog(db, auth, { action: 'update', entryId, userId: entry.user_id, fullName: entry.full_name, siteName: site.name,
      what: `out at ${clock(left)}`, reason, before: { clockedOutAt: null, breakMinutes: 0 }, after: { clockedOutAt: left, breakMinutes } });
  });
  return list(auth);
}
