// GET /api/v1/audit: the business's activity log, newest first (K3). Owner only.
// GET /api/v1/admin/audit: what the Platform Admin changed. Those entries belong to no business.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { query } from '../../db/pool.js';

const PAGE = 50;
export const ENTITY_TYPES = ['project', 'stage', 'job', 'assignment', 'file', 'user', 'client', 'supplier', 'subcontractor', 'work_package', 'progress_claim', 'job_expense', 'defect', 'rating', 'swms', 'toolbox_talk', 'incident', 'site_induction', 'material', 'order', 'cost_code', 'budget', 'quote', 'variation', 'invoice', 'employee', 'time_entry', 'roster', 'leave', 'worker_invoice', 'expense_claim', 'expense_category', 'pay_run', 'asset', 'hire', 'calendar_event', 'diary', 'brochure', 'enquiry', 'person_document', 'export', 'tenant'];
const PLATFORM_TYPES = ['tenant', 'plan', 'trade', 'tax_setting', 'invitation_template', 'pdf_template', 'help_manual'];

async function readLog(tenantId, types, { type, q: search, before: olderThan }) {
  const params = [tenantId];
  let where = 'a.tenant_id IS NOT DISTINCT FROM $1::uuid';
  if (tenantId) where = 'a.tenant_id = $1'; // the plain form can use the index
  if (types.includes(type)) {
    params.push(type);
    where += ` AND a.entity_type = $${params.length}`;
  }
  const q = typeof search === 'string' ? search.trim().slice(0, 100) : '';
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where += ` AND (lower(a.summary) LIKE $${params.length} OR lower(u.full_name) LIKE $${params.length})`;
  }
  // Keyset paging: "older than this entry", which stays correct while new entries arrive
  const before = Number.parseInt(olderThan, 10);
  if (Number.isSafeInteger(before) && before > 0) {
    params.push(before);
    where += ` AND a.id < $${params.length}`;
  }
  const { rows } = await query(
    `SELECT a.id, a.action, a.entity_type, a.entity_id, a.summary, a.before_data, a.after_data, a.created_at,
            u.full_name AS actor_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
      WHERE ${where}
      ORDER BY a.id DESC
      LIMIT ${PAGE + 1}`,
    params,
  );
  const page = rows.slice(0, PAGE);
  return {
    items: page.map((r) => ({
      id: Number(r.id), action: r.action, entityType: r.entity_type, entityId: r.entity_id, summary: r.summary,
      actorName: r.actor_name, before: r.before_data, after: r.after_data, createdAt: r.created_at,
    })),
    nextBefore: rows.length > PAGE ? Number(page[page.length - 1].id) : null,
  };
}

const router = Router();
router.get('/', authenticate, passwordGate, requireRole('owner'), async (req, res) => res.json(await readLog(req.auth.tenantId, ENTITY_TYPES, req.query)));
export default router;

export const platformAuditRoutes = Router();
platformAuditRoutes.get('/', authenticate, passwordGate, requireRole('platform_admin'), async (req, res) => res.json(await readLog(null, PLATFORM_TYPES, req.query)));
