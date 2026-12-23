// Warns the office and the site supervisors when a project gets too slow (C4). Only in work hours.
import { query, withTransaction } from '../db/pool.js';
import { addDays, dayText, hourLocal, todayLocal } from '../lib/dates.js';
import { doneRecently, forecast, nextWarning } from '../lib/forecast.js';
import { notify, officeIds } from '../lib/notify.js';

// tenantId limits the run to one business (used by tests)
export async function runProjectJobs({ now = new Date(), tenantId = null } = {}) {
  const hour = hourLocal(now);
  if (hour < 8 || hour >= 17) return { lateWarnings: 0 };
  const today = todayLocal(now);
  const { rows } = await query(
    `SELECT p.id, p.tenant_id, p.name, p.status, p.start_date, p.target_end_date, p.jobs_total, p.jobs_done, p.late_told_finish, p.stalled_told, ${doneRecently('$1::date')} AS done_lately
       FROM projects p JOIN tenants t ON t.id = p.tenant_id AND t.status = 'active'
      WHERE p.status IN ('planned', 'in_progress') AND p.jobs_done < p.jobs_total AND p.start_date < $2 AND ($3::uuid IS NULL OR p.tenant_id = $3)`,
    [today, addDays(today, -7), tenantId]);
  let given = 0;
  for (const p of rows) {
    const f = forecast({ status: p.status, jobsTotal: p.jobs_total, jobsDone: p.jobs_done, doneLately: p.done_lately, startDate: p.start_date, targetEndDate: p.target_end_date, today });
    const next = nextWarning(f, { finish: p.late_told_finish, stalled: p.stalled_told });
    if (next.finish === p.late_told_finish && next.stalled === p.stalled_told) continue;
    given += await withTransaction(async (db) => {
      // Claims the warning: of two servers that run at once, only one still finds the old values
      const { rowCount } = await db.query(
        `UPDATE projects SET late_told_finish = $2, stalled_told = $3 WHERE id = $1 AND late_told_finish IS NOT DISTINCT FROM $4 AND stalled_told = $5`,
        [p.id, next.finish, next.stalled, p.late_told_finish, p.stalled_told]);
      if (!rowCount || !next.warn) return 0;
      const { rows: supervisors } = await db.query(
        `SELECT user_id FROM project_assignments WHERE project_id = $1 AND role_on_project = 'supervisor' AND status = 'active'`, [p.id]);
      const left = p.jobs_total - p.jobs_done;
      await notify(db, {
        tenantId: p.tenant_id, userIds: [...await officeIds(db, p.tenant_id, 'projects'), ...supervisors.map((s) => s.user_id)], kind: 'forecast', link: `/projects/${p.id}`,
        ...(next.warn === 'late'
          ? { title: `${p.name} may finish ${f.lateDays} days late`, body: `At the speed of the last 4 weeks, the ${left} open jobs are done on ${dayText(f.finish)}.` }
          : { title: `${p.name} stands still`, body: `No job was finished in the last 4 weeks. ${left} ${left === 1 ? 'is' : 'are'} still open.` }),
      });
      return 1;
    });
  }
  return { lateWarnings: given };
}
