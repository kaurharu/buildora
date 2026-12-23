// The merged calendar (K6, feature 6.5). Nothing is copied: each part reads its own table and answers in the same shape,
// so a delivery that moves is right here at once.
import { hasArea } from '../../lib/access.js';
import { query } from '../../db/pool.js';

// Each part belongs to an area, so an Office Admin sees only entries of the screens that are open to them.
// $1 tenant, $2 first day shown, $3 last day shown. An entry belongs here when it starts before the end and ends after the start.
const PARTS = [
  ['calendar', `SELECT 'site' AS kind, e.id, e.day AS first_day, e.day AS last_day, to_char(e.start_time, 'HH24:MI') AS time, e.title, p.name AS detail, '/calendar/events/' || e.id AS link
     FROM calendar_events e LEFT JOIN projects p ON p.id = e.project_id WHERE e.tenant_id = $1 AND e.day BETWEEN $2 AND $3`],
  ['calendar', `SELECT 'site', id, start_date, start_date, NULL, name || ' starts', NULL, '/projects/' || id
     FROM projects WHERE tenant_id = $1 AND start_date BETWEEN $2 AND $3`],
  ['calendar', `SELECT 'site', id, target_end_date, target_end_date, NULL, name || ' should be finished', NULL, '/projects/' || id
     FROM projects WHERE tenant_id = $1 AND target_end_date BETWEEN $2 AND $3 AND status IN ('planned', 'in_progress')`],
  ['calendar', `SELECT 'site', d.id, d.due_on, d.due_on, NULL, 'Defect due: ' || d.title, p.name, '/defects/' || d.id
     FROM defects d JOIN projects p ON p.id = d.project_id WHERE d.tenant_id = $1 AND d.due_on BETWEEN $2 AND $3 AND d.status <> 'closed'`],
  ['orders', `SELECT 'delivery', o.id, x.day, x.day, NULL, CASE WHEN o.status = 'delivered' THEN 'Delivered by ' ELSE 'Delivery from ' END || s.business_name,
          p.name || CASE WHEN o.status = 'delivered' OR o.time_of_day = 'any' THEN '' ELSE ', ' || o.time_of_day END, '/orders/' || o.id
     FROM orders o JOIN suppliers s ON s.id = o.supplier_id JOIN projects p ON p.id = o.project_id
     CROSS JOIN LATERAL (SELECT coalesce(o.delivered_on, o.deliver_on) AS day) x
    WHERE o.tenant_id = $1 AND o.status <> 'draft' AND x.day BETWEEN $2 AND $3`],
  ['subcontractors', `SELECT 'subcontractor', w.id, x.first_day, x.last_day, NULL, t.business_name || ': ' || c.name,
          p.name || CASE WHEN w.status = 'sent' THEN ', not accepted yet' ELSE '' END, '/work-packages/' || w.id
     FROM work_packages w JOIN tenants t ON t.id = w.sub_tenant_id JOIN trade_categories c ON c.id = w.trade_category_id JOIN projects p ON p.id = w.project_id
     CROSS JOIN LATERAL (SELECT coalesce(w.starts_on, w.ends_on) AS first_day, coalesce(w.ends_on, w.starts_on) AS last_day) x
    WHERE w.tenant_id = $1 AND w.status IN ('sent', 'accepted', 'working', 'complete') AND x.first_day <= $3 AND x.last_day >= $2`],
  ['assets', `SELECT 'equipment', b.id, b.first_day, b.last_day, NULL, a.name, p.name, '/assets/' || a.id
     FROM asset_bookings b JOIN assets a ON a.id = b.asset_id JOIN projects p ON p.id = b.project_id
    WHERE b.tenant_id = $1 AND b.first_day <= $3 AND b.last_day >= $2`],
  ['hires', `SELECT 'equipment', h.id, h.first_day, x.last_day, NULL, 'Hired: ' || h.machine, p.name, '/hires/' || h.id
     FROM hires h JOIN projects p ON p.id = h.project_id CROSS JOIN LATERAL (SELECT coalesce(h.returned_on, h.last_day) AS last_day) x
    WHERE h.tenant_id = $1 AND h.status IN ('booked', 'returned') AND h.first_day <= $3 AND x.last_day >= $2`],
  ['assets', `SELECT 'equipment', k.id, k.due_on, k.due_on, NULL, k.title || CASE k.kind WHEN 'paper' THEN ' ends' ELSE ' due' END, a.name, '/asset-checks/' || k.id
     FROM asset_checks k JOIN assets a ON a.id = k.asset_id
    WHERE k.tenant_id = $1 AND k.removed_at IS NULL AND a.status = 'active' AND k.due_on BETWEEN $2 AND $3`],
  ['leave', `SELECT 'people', l.id, l.first_day, l.last_day, NULL, u.full_name || CASE l.type WHEN 'unavailable' THEN ' is not available' ELSE ' is on leave' END, NULL, '/leave'
     FROM leave_requests l JOIN users u ON u.id = l.user_id
    WHERE l.tenant_id = $1 AND l.status = 'approved' AND l.first_day <= $3 AND l.last_day >= $2`],
  ['payroll', `SELECT 'money', id, pay_on, pay_on, NULL, 'Payday', CASE status WHEN 'draft' THEN 'Pay run is still a draft' END, '/payroll/' || id
     FROM pay_runs WHERE tenant_id = $1 AND pay_on BETWEEN $2 AND $3`],
  ['invoices', `SELECT 'money', id, due_on, due_on, NULL, 'Invoice due from ' || buyer_name, job_name, '/invoices/' || id
     FROM invoices WHERE tenant_id = $1 AND status = 'issued' AND due_on BETWEEN $2 AND $3`],
];

export async function findEntries(auth, from, to) {
  const parts = PARTS.filter(([area]) => hasArea(auth, area)).map(([, sql]) => sql);
  const { rows } = await query(
    `SELECT kind, id, first_day AS "firstDay", last_day AS "lastDay", time, title, detail, link
       FROM (${parts.join('\nUNION ALL\n')}) entries ORDER BY first_day, time NULLS FIRST, title, id`,
    [auth.tenantId, from, to],
  );
  return rows;
}

export async function findEvent(db, tenantId, id, lock = '') {
  const { rows } = await db.query(
    `SELECT e.id, e.title, e.day, to_char(e.start_time, 'HH24:MI') AS "startTime", e.project_id AS "projectId", e.notes, u.full_name AS "createdBy"
       FROM calendar_events e JOIN users u ON u.id = e.created_by WHERE e.tenant_id = $1 AND e.id = $2 ${lock}`, [tenantId, id]);
  return rows[0] || null;
}
