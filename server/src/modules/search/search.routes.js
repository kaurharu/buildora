// GET /api/v1/search?q=: one search box across projects, people and files (6.3).
// Results never go beyond what the user can already open (DS-02, DS-03).
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { query } from '../../db/pool.js';
import { listProjects } from '../projects/projects.repository.js';
import { maySeeFiles } from '../projects/projects.service.js';
import { hasArea, mayUse } from '../../lib/access.js';

const router = Router();
const ADMINS = ['owner', 'office_admin'];
const LIMIT = 8;

router.get('/', authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee', 'client'), async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  if (q.length < 2) return res.json({ q, projects: [], people: [], files: [] });
  const auth = req.auth;
  const like = `%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

  // Projects: the same scoped query as the project register
  const seesProjects = mayUse(auth, 'GET', '/projects/any');
  const matching = seesProjects ? await listProjects(auth, { q }) : [];
  const projects = matching.slice(0, LIMIT).map((p) => ({ id: p.id, name: p.name, suburb: p.suburb, status: p.status }));

  // People: only the owner and Office Admin search staff and clients, each if it is open to them
  let people = [];
  if (ADMINS.includes(auth.role)) {
    const { rows } = await query(
      `SELECT * FROM (
         SELECT u.id, u.full_name, u.email, m.role FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.tenant_id = $1
         UNION ALL SELECT u.id, c.full_name, u.email, 'client' FROM client_profiles c JOIN users u ON u.id = c.user_id WHERE c.tenant_id = $1) p
        WHERE (lower(full_name) LIKE $2 OR lower(email::text) LIKE $2) AND CASE WHEN role = 'client' THEN $3::boolean ELSE $4::boolean END
        ORDER BY full_name LIMIT ${LIMIT}`,
      [auth.tenantId, like, hasArea(auth, 'clients'), hasArea(auth, 'users')],
    );
    people = rows.map((r) => ({ id: r.id, fullName: r.full_name, email: r.email, role: r.role }));
  }

  // Photos and documents: in projects the user can see; clients only shared ones
  const kinds = ['photo', 'document'].filter((kind) => maySeeFiles(auth, kind));
  const visible = seesProjects && kinds.length ? (await listProjects(auth, {})).map((p) => p.id) : [];
  let files = [];
  if (visible.length) {
    const { rows } = await query(
      `SELECT f.id, f.kind, f.original_name, f.caption, f.category, f.project_id, p.name AS project_name
         FROM files f JOIN projects p ON p.id = f.project_id
        WHERE f.tenant_id = $1 AND f.project_id = ANY($2::uuid[]) AND f.status = 'ready' AND f.deleted_at IS NULL
          AND ($4 OR f.share_with_client) AND f.kind = ANY($5)
          AND (lower(f.original_name) LIKE $3 OR lower(coalesce(f.caption, '')) LIKE $3 OR lower(coalesce(f.category, '')) LIKE $3)
        ORDER BY f.created_at DESC LIMIT ${LIMIT}`,
      [auth.tenantId, visible, like, auth.role !== 'client', kinds],
    );
    files = rows.map((r) => ({ id: r.id, kind: r.kind, name: r.caption || r.original_name, category: r.category, projectId: r.project_id, projectName: r.project_name }));
  }

  res.json({ q, projects, people, files });
});

export default router;
