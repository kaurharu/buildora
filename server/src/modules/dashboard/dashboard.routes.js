// GET /api/v1/dashboard: role dashboard data (FR-DSH-01 to 04)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { query } from '../../db/pool.js';
import { HEALTH_ORDER } from '../../lib/health.js';
import { mayUse } from '../../lib/access.js';
import * as projects from '../projects/projects.service.js';

const router = Router();

router.get('/', authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee', 'client'), async (req, res) => {
  const items = mayUse(req.auth, 'GET', '/projects') ? (await projects.list(req.auth, {})).items : [];
  // Owners and Office Admins: every active project, Late first (FR-DSH-01)
  const active = items.filter((p) => p.status !== 'closed' && (req.auth.role === 'client' || p.status !== 'completed'));
  active.sort((a, b) => HEALTH_ORDER[a.health.color] - HEALTH_ORDER[b.health.color] || a.name.localeCompare(b.name));

  const counts = { red: 0, yellow: 0, green: 0 };
  for (const p of active) counts[p.health.color] += 1;

  // Supervisors: open jobs on each assigned project (FR-DSH-02)
  let openJobs = {};
  if (req.auth.role === 'supervisor' && active.length) {
    const { rows } = await query(
      `SELECT project_id, count(*)::int AS n FROM jobs WHERE tenant_id = $1 AND project_id = ANY($2) AND is_done = false GROUP BY project_id`,
      [req.auth.tenantId, active.map((p) => p.id)],
    );
    openJobs = Object.fromEntries(rows.map((r) => [r.project_id, r.n]));
  }

  res.json({
    counts,
    projects: active.map((p) => ({ ...p, openJobs: openJobs[p.id] ?? Math.max(0, p.jobsTotal - p.jobsDone) })),
    // Clients also see closed projects read-only (FR-CLI-03)
    closedProjects: req.auth.role === 'client' ? items.filter((p) => p.status === 'closed') : undefined,
  });
});

export default router;
