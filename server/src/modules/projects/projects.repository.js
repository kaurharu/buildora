// SQL for projects, team, stages and jobs. tenantId comes from the token, never the request (DS-01).
import { query } from '../../db/pool.js';
import { doneRecently } from '../../lib/forecast.js';

const PROJECT_COLUMNS = `
  p.id, p.tenant_id, p.name, p.street, p.suburb, rtrim(p.state) AS state, p.postcode, p.property_type, p.ncc_class,
  p.latitude::float8 AS latitude, p.longitude::float8 AS longitude,
  p.start_date, p.target_end_date, p.notes, p.crew_needed, p.geofence_m, p.status, p.jobs_total, p.jobs_done, p.progress_pct, ${doneRecently()} AS done_lately,
  p.completed_at, p.closed_at, p.created_at,
  (SELECT ht.health_green_gap FROM tenants ht WHERE ht.id = p.tenant_id) AS health_green_gap,
  (SELECT ht.health_yellow_gap FROM tenants ht WHERE ht.id = p.tenant_id) AS health_yellow_gap,
  (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM project_assignments pa JOIN users u ON u.id = pa.user_id
    WHERE pa.project_id = p.id AND pa.role_on_project = 'supervisor' AND pa.status = 'active') AS supervisor_names,
  (SELECT string_agg(c.full_name, ', ' ORDER BY c.full_name) FROM project_assignments pa JOIN client_profiles c ON c.tenant_id = pa.tenant_id AND c.user_id = pa.user_id
    WHERE pa.project_id = p.id AND pa.role_on_project = 'client') AS client_names`;

// DS-02 and DS-03: owners and Office Admins see every project; others only through an assignment
function scope(auth, params) {
  if (['owner', 'office_admin'].includes(auth.role)) return '';
  params.push(auth.userId);
  const statuses = auth.role === 'client' ? `('active', 'archived')` : `('active')`;
  return ` AND EXISTS (SELECT 1 FROM project_assignments pa
                        WHERE pa.project_id = p.id AND pa.user_id = $${params.length} AND (pa.role_on_project = 'client') = ${auth.role === 'client'} AND pa.status IN ${statuses})`;
}

export async function listProjects(auth, { q, status } = {}) {
  const params = [auth.tenantId];
  let where = `p.tenant_id = $1${scope(auth, params)}`;
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where += ` AND (lower(p.name) LIKE $${params.length} OR lower(p.suburb) LIKE $${params.length})`;
  }
  if (status) {
    params.push(status);
    where += ` AND p.status = $${params.length}`;
  }
  const { rows } = await query(
    `SELECT ${PROJECT_COLUMNS} FROM projects p WHERE ${where} ORDER BY p.created_at DESC LIMIT 500`,
    params,
  );
  return rows;
}

export async function findProject(auth, projectId) {
  const params = [auth.tenantId, projectId];
  const { rows } = await query(
    `SELECT ${PROJECT_COLUMNS} FROM projects p WHERE p.tenant_id = $1 AND p.id = $2${scope(auth, params)}`,
    params,
  );
  return rows[0] || null;
}

// photo_count: ready photos of each stage (C6); a client counts only photos shared with them
export async function findStagesWithJobs(tenantId, projectId, { clientView = false } = {}) {
  const { rows } = await query(
    `SELECT s.id, s.name, s.sort_order, s.jobs_total, s.jobs_done, s.progress_pct,
            (SELECT count(*)::int FROM files f
              WHERE f.tenant_id = s.tenant_id AND f.stage_id = s.id AND f.kind = 'photo' AND f.status = 'ready'
                AND f.deleted_at IS NULL AND (NOT $3 OR f.share_with_client)) AS photo_count,
            COALESCE(json_agg(json_build_object(
                       'id', j.id, 'title', j.title, 'sortOrder', j.sort_order, 'isDone', j.is_done,
                       'doneAt', j.done_at, 'doneBy', du.full_name) ORDER BY j.sort_order)
                     FILTER (WHERE j.id IS NOT NULL), '[]') AS jobs
       FROM stages s
       LEFT JOIN jobs j ON j.stage_id = s.id
       LEFT JOIN users du ON du.id = j.done_by
      WHERE s.tenant_id = $1 AND s.project_id = $2
      GROUP BY s.id
      ORDER BY s.sort_order`,
    [tenantId, projectId, clientView],
  );
  return rows;
}

export async function findTeam(tenantId, projectId) {
  const { rows } = await query(
    `SELECT u.id, coalesce(c.full_name, u.full_name) AS full_name, u.email, CASE WHEN c.id IS NULL THEN u.phone ELSE c.phone END AS phone, pa.role_on_project, pa.status, pa.can_see_orders
       FROM project_assignments pa JOIN users u ON u.id = pa.user_id
       LEFT JOIN client_profiles c ON pa.role_on_project = 'client' AND c.tenant_id = pa.tenant_id AND c.user_id = pa.user_id
      WHERE pa.tenant_id = $1 AND pa.project_id = $2
      ORDER BY array_position(ARRAY['supervisor','worker','client'], pa.role_on_project), 2`,
    [tenantId, projectId],
  );
  return rows;
}

export async function isActiveClient(tenantId, userId) {
  const { rowCount } = await query(`SELECT 1 FROM client_profiles WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`, [tenantId, userId]);
  return rowCount > 0;
}

export async function findMembership(tenantId, userId) {
  const { rows } = await query(
    `SELECT role, status FROM memberships WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId],
  );
  return rows[0] || null;
}

export async function isActiveAssignee(projectId, userId) {
  const { rowCount } = await query(
    `SELECT 1 FROM project_assignments WHERE project_id = $1 AND user_id = $2 AND role_on_project <> 'client' AND status = 'active'`,
    [projectId, userId],
  );
  return rowCount > 0;
}

// Recount stages and the project from the jobs table (System Design 4.9), inside a transaction.
// Counting again (instead of adding 1) means the numbers can never drift.
export async function recount(db, tenantId, projectId, stageIds = []) {
  await db.query(`SELECT id FROM projects WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, [tenantId, projectId]);
  for (const stageId of stageIds) {
    await db.query(
      `UPDATE stages s
          SET jobs_total = c.total, jobs_done = c.done,
              progress_pct = CASE WHEN c.total = 0 THEN 0 ELSE round(c.done * 100.0 / c.total) END
         FROM (SELECT count(*)::int AS total, (count(*) FILTER (WHERE is_done))::int AS done
                 FROM jobs WHERE tenant_id = $1 AND stage_id = $2) c
        WHERE s.tenant_id = $1 AND s.id = $2`,
      [tenantId, stageId],
    );
  }
  const { rows } = await db.query(
    `UPDATE projects p
        SET jobs_total = c.total, jobs_done = c.done,
            progress_pct = CASE WHEN c.total = 0 THEN 0 ELSE round(c.done * 100.0 / c.total) END,
            status = CASE WHEN p.status = 'planned' AND c.done > 0 THEN 'in_progress' ELSE p.status END
       FROM (SELECT count(*)::int AS total, (count(*) FILTER (WHERE is_done))::int AS done
               FROM jobs WHERE tenant_id = $1 AND project_id = $2) c
      WHERE p.tenant_id = $1 AND p.id = $2
      RETURNING p.jobs_total, p.jobs_done, p.progress_pct, p.status`,
    [tenantId, projectId],
  );
  return rows[0];
}
