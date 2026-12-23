// Ratings of subcontractors (H5). The main contractor and the client each rate a finished job once, and may change it later.
// The rated business reads everything; everyone else sees only the average, in the directory.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { businessRule, errors } from '../../lib/errors.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { findProject } from '../projects/projects.repository.js';

const RATING = `
  SELECT r.id, r.work_package_id AS "jobId", r.side, r.quality, r.timeliness, r.communication, r.comment, r.updated_at AS at,
         u.full_name AS by, m.business_name AS "mainName", tc.name AS trade, p.name AS "projectName"
    FROM ratings r
    JOIN users u ON u.id = r.rated_by
    JOIN tenants m ON m.id = r.tenant_id
    JOIN work_packages w ON w.id = r.work_package_id
    JOIN trade_categories tc ON tc.id = w.trade_category_id
    JOIN projects p ON p.id = w.project_id`;

// Every rating counts the same: its three numbers together, then the average of all ratings
export async function averageOf(tenantId) {
  const { rows: [a] } = await query(
    `SELECT count(*)::int AS count, round(avg((quality + timeliness + communication) / 3.0), 1)::float8 AS average, round(avg(quality), 1)::float8 AS quality,
            round(avg(timeliness), 1)::float8 AS timeliness, round(avg(communication), 1)::float8 AS communication FROM ratings WHERE sub_tenant_id = $1`, [tenantId]);
  return a;
}

export async function received(auth, { limit, offset }) {
  const { rows } = await query(`${RATING} WHERE r.sub_tenant_id = $1 ORDER BY r.updated_at DESC, r.id LIMIT $2 OFFSET $3`, [auth.tenantId, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows, hasMore: page.hasMore, average: await averageOf(auth.tenantId) };
}

// The ratings of one job, for the offices of both businesses
export async function forJob(auth, jobId) {
  const { rows: [w] } = await query(
    `SELECT tenant_id = $1 AS "isMain", status FROM work_packages
      WHERE id = $2 AND (tenant_id = $1 OR (sub_tenant_id = $1 AND status IN ('accepted', 'working', 'complete', 'cancelled')))`, [auth.tenantId, jobId]);
  if (!w) throw errors.notFound('Job');
  const { rows } = await query(`${RATING} WHERE r.work_package_id = $1 ORDER BY r.side`, [jobId]);
  return { canRate: w.isMain && w.status === 'complete', items: rows };
}

// The client's list: finished jobs of subcontractors on their projects, with their own rating
export async function forClient(auth, { limit, offset }) {
  const { rows } = await query(
    `SELECT w.id, tc.name AS trade, s.business_name AS "subName", p.name AS "projectName", w.completed_at AS "completedAt",
            CASE WHEN r.id IS NOT NULL THEN json_build_object('quality', r.quality, 'timeliness', r.timeliness, 'communication', r.communication, 'comment', r.comment) END AS rating
       FROM work_packages w
       JOIN project_assignments pa ON pa.tenant_id = w.tenant_id AND pa.project_id = w.project_id AND pa.user_id = $2 AND pa.role_on_project = 'client' AND pa.status = 'active'
       JOIN projects p ON p.id = w.project_id
       JOIN trade_categories tc ON tc.id = w.trade_category_id
       JOIN tenants s ON s.id = w.sub_tenant_id
       LEFT JOIN ratings r ON r.work_package_id = w.id AND r.side = 'client'
      WHERE w.tenant_id = $1 AND w.status = 'complete'
      ORDER BY (r.id IS NOT NULL), w.completed_at DESC, w.id LIMIT $3 OFFSET $4`, [auth.tenantId, auth.userId, limit + 1, offset]);
  const page = nextPage(rows, limit);
  return { items: page.rows, hasMore: page.hasMore };
}

export async function rate(auth, jobId, input) {
  const side = auth.role === 'client' ? 'client' : 'builder';
  return withTransaction(async (db) => {
    const { rows: [w] } = await db.query(
      `SELECT w.project_id, w.sub_tenant_id, w.status, tc.name AS trade, p.name AS project_name, s.business_name AS sub_name, m.business_name AS main_name
         FROM work_packages w JOIN trade_categories tc ON tc.id = w.trade_category_id JOIN projects p ON p.id = w.project_id
         JOIN tenants m ON m.id = w.tenant_id JOIN tenants s ON s.id = w.sub_tenant_id
        WHERE w.tenant_id = $1 AND w.id = $2 FOR UPDATE OF w`, [auth.tenantId, jobId]);
    // A client can rate only on their own projects
    if (!w || (side === 'client' && !(await findProject(auth, w.project_id)))) throw errors.notFound('Job');
    if (w.status !== 'complete') throw businessRule('JOB_NOT_COMPLETE', 'You can rate this job when it is complete.');
    const { rows: [before] } = await db.query('SELECT quality, timeliness, communication, comment FROM ratings WHERE work_package_id = $1 AND side = $2', [jobId, side]);
    const { rows: [saved] } = await db.query(
      `INSERT INTO ratings (tenant_id, sub_tenant_id, work_package_id, side, rated_by, quality, timeliness, communication, comment)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (work_package_id, side) DO UPDATE SET rated_by = excluded.rated_by, quality = excluded.quality, timeliness = excluded.timeliness,
         communication = excluded.communication, comment = excluded.comment
       RETURNING id, quality, timeliness, communication, comment`,
      [auth.tenantId, w.sub_tenant_id, jobId, side, auth.userId, input.quality, input.timeliness, input.communication, input.comment]);
    const { id, ...rating } = saved;
    const who = side === 'client' ? 'The client' : w.main_name;
    await recordAudit(db, {
      tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'rating', entityId: id, action: before ? 'update' : 'create',
      summary: `${who} rated ${w.sub_name} for ${w.trade} on ${w.project_name}`, before, after: rating,
    });
    if (!before) {
      await notify(db, { tenantId: w.sub_tenant_id, userIds: await officeIds(db, w.sub_tenant_id, 'jobs-for-others', 'subcontractors'), kind: 'rating', link: '/ratings',
        title: `${who} rated your work`, body: `${w.trade} · ${w.project_name}` });
    }
    return rating;
  });
}
