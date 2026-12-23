// Project budgets (CR-07). Every query filters by tenant_id; sums are done by PostgreSQL in numeric.
import { query } from '../../db/pool.js';
import { gstRateAt } from '../../lib/gst.js';
import { hireCost } from '../hires/hireCost.js';

export async function findBudget(tenantId, projectId, db = { query }) {
  const { rows } = await db.query(
    `SELECT b.target_amount, b.contract_price, b.contingency_pct::float8 AS contingency_pct, b.updated_at,
            c.contingency_amount, b.contract_price - b.target_amount - c.contingency_amount AS expected_profit,
            l.split_amount, b.target_amount - l.split_amount AS unsplit_amount
       FROM project_budgets b
       CROSS JOIN LATERAL (SELECT round(b.target_amount * b.contingency_pct / 100, 2) AS contingency_amount) c
       CROSS JOIN LATERAL (SELECT coalesce(sum(target_amount), 0.00) AS split_amount FROM budget_lines
                            WHERE tenant_id = b.tenant_id AND project_id = b.project_id) l
      WHERE b.tenant_id = $1 AND b.project_id = $2`,
    [tenantId, projectId],
  );
  return rows[0] || null;
}

export async function findLines(tenantId, projectId, db = { query }) {
  const { rows } = await db.query(
    `SELECT l.cost_code_id, l.target_amount, c.code, c.name
       FROM budget_lines l JOIN cost_codes c ON c.tenant_id = l.tenant_id AND c.id = l.cost_code_id
      WHERE l.tenant_id = $1 AND l.project_id = $2
      ORDER BY CASE WHEN c.code ~ '^[0-9]+$' THEN c.code::bigint END NULLS LAST, c.code`,
    [tenantId, projectId],
  );
  return rows;
}

// Two people saving the same budget wait for each other here
export async function lockProject(db, tenantId, projectId) {
  const { rows } = await db.query('SELECT name, status FROM projects WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, projectId]);
  return rows[0] || null;
}

// Codes this budget may use: active ones, and archived ones it already had
export async function findUsableCodes(db, tenantId, projectId, ids) {
  const { rows } = await db.query(
    `SELECT id FROM cost_codes c
      WHERE tenant_id = $1 AND id = ANY($3::uuid[])
        AND (status = 'active' OR EXISTS (SELECT 1 FROM budget_lines l WHERE l.tenant_id = $1 AND l.project_id = $2 AND l.cost_code_id = c.id))
      FOR SHARE`,
    [tenantId, projectId, ids],
  );
  return new Set(rows.map((r) => r.id));
}

export async function saveBudget(db, auth, projectId, b) {
  await db.query(
    `INSERT INTO project_budgets (tenant_id, project_id, target_amount, contract_price, contingency_pct, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (project_id) DO UPDATE
        SET target_amount = excluded.target_amount, contract_price = excluded.contract_price, contingency_pct = excluded.contingency_pct`,
    [auth.tenantId, projectId, b.targetAmount, b.contractPrice, b.contingencyPct, auth.userId],
  );
  await db.query('DELETE FROM budget_lines WHERE tenant_id = $1 AND project_id = $2', [auth.tenantId, projectId]);
  await db.query(
    `INSERT INTO budget_lines (tenant_id, project_id, cost_code_id, target_amount)
     SELECT $1, $2, x."costCodeId", x."targetAmount"
       FROM jsonb_to_recordset($3::jsonb) AS x("costCodeId" uuid, "targetAmount" numeric)`,
    [auth.tenantId, projectId, JSON.stringify(b.lines)],
  );
}

// Approved variations (D4): what they cost and what the client pays, per cost code and without GST. Added up each time,
// so the original budget stays as it was typed and a saved budget form can never undo a variation.
export async function findVariations(tenantId, projectId) {
  const { rows } = await query(
    `SELECT v.cost_code_id, c.code, c.name, count(*)::int AS count, sum(v.cost_amount) AS cost, sum(v.price_amount) AS price
       FROM variations v LEFT JOIN cost_codes c ON c.tenant_id = v.tenant_id AND c.id = v.cost_code_id
      WHERE v.tenant_id = $1 AND v.project_id = $2 AND v.status = 'approved'
      GROUP BY v.cost_code_id, c.code, c.name`,
    [tenantId, projectId],
  );
  return rows;
}

// What a project costs, line by line and without GST (E9, F12). Nothing here is stored, so it can never be out of date.
// Committed: every order that was sent, every job a subcontractor accepted (CR-06), and every approved expense claim. Actual: the delivered orders and those claims,
// because a claim is money that was already spent. A subcontractor's job moves from committed
// to actual with each progress claim that is approved (H4); of a cancelled job only that part is left.
// What a subcontractor bought (H8) comes on top of the agreed price, on a claim or on its own. After delivery only what arrived counts, so short items stop counting.
// A booked hire (G4) moves to actual day by day.
// Drafts are only plans and never count. The reports use the same sums.
// $1 is the tenant. oneProject: $2 is the project.
export const projectCosts = ({ oneProject = false } = {}) => `
     lines AS (
       SELECT o.id AS order_id, o.project_id, o.cost_code_id, o.status = 'delivered' AS delivered, i.unit_price IS NULL AS unpriced, i.price_includes_gst,
              round(CASE WHEN o.status = 'delivered' THEN i.received_quantity ELSE i.quantity END * i.unit_price, 2) AS line_total,
              ${gstRateAt('coalesce(o.sent_at, now())')} AS gst_rate
         FROM orders o JOIN order_items i ON i.tenant_id = o.tenant_id AND i.order_id = o.id
        WHERE o.tenant_id = $1 ${oneProject ? 'AND o.project_id = $2' : ''} AND o.status <> 'draft'
     ), jobs AS (
       SELECT w.id, w.project_id, w.cost_code_id, w.status, w.agreed_price,
              coalesce(a.work, 0.00) AS approved, coalesce(a.work + a.expenses, 0.00) AS spent
         FROM work_packages w
         LEFT JOIN LATERAL (
           SELECT sum(c.subtotal - c.expenses_amount) AS work, sum(c.expenses_amount) AS expenses FROM progress_claims c
            WHERE c.tenant_id = w.tenant_id AND c.work_package_id = w.id AND c.status IN ('approved', 'delayed', 'paid')
         ) a ON true
        WHERE w.tenant_id = $1 ${oneProject ? 'AND w.project_id = $2' : ''} AND w.status IN ('accepted', 'working', 'complete', 'cancelled')
     ), hired AS (
       SELECT h.id, h.project_id, h.cost_code_id, k.total, k.spent FROM hires h CROSS JOIN LATERAL (${hireCost}) k
        WHERE h.tenant_id = $1 ${oneProject ? 'AND h.project_id = $2' : ''} AND h.status IN ('booked', 'returned')
     ), costs AS (
       SELECT order_id, NULL::uuid AS claim_id, NULL::uuid AS package_id, NULL::uuid AS hire_id, project_id, cost_code_id, delivered, unpriced,
              coalesce(CASE WHEN price_includes_gst THEN round(line_total / (1 + gst_rate / 100), 2) ELSE line_total END, 0.00) AS cost
         FROM lines
       UNION ALL
       SELECT NULL, id, NULL, NULL, project_id, cost_code_id, true, false, amount - gst_amount
         FROM expense_claims
        WHERE tenant_id = $1 ${oneProject ? 'AND project_id = $2' : ''} AND status IN ('approved', 'delayed', 'paid')
       UNION ALL
       SELECT NULL, NULL, id, NULL, project_id, cost_code_id, true, false, spent FROM jobs WHERE spent > 0
       UNION ALL
       SELECT NULL, NULL, id, NULL, project_id, cost_code_id, false, false, agreed_price - approved FROM jobs WHERE status <> 'cancelled' AND agreed_price > approved
       UNION ALL
       SELECT NULL, NULL, w.id, NULL, w.project_id, w.cost_code_id, true, false, e.amount - e.gst_amount
         FROM job_expenses e JOIN work_packages w ON w.tenant_id = e.tenant_id AND w.id = e.work_package_id
        WHERE e.tenant_id = $1 ${oneProject ? 'AND w.project_id = $2' : ''} AND e.status IN ('approved', 'delayed', 'paid')
       UNION ALL
       SELECT NULL, NULL, NULL, id, project_id, cost_code_id, true, false, spent FROM hired WHERE spent > 0
       UNION ALL
       SELECT NULL, NULL, NULL, id, project_id, cost_code_id, false, false, total - spent FROM hired WHERE total > spent
     )`;

export async function findCosts(tenantId, projectId) {
  const { rows } = await query(
    `WITH ${projectCosts({ oneProject: true })}
     SELECT c.id AS cost_code_id, c.code, c.name, sum(l.cost) AS committed, coalesce(sum(l.cost) FILTER (WHERE l.delivered), 0.00) AS actual,
            coalesce(sum(l.cost) FILTER (WHERE l.claim_id IS NOT NULL), 0.00) AS claimed, count(l.claim_id)::int AS claim_count, count(DISTINCT l.package_id)::int AS package_count, count(DISTINCT l.hire_id)::int AS hire_count,
            count(DISTINCT l.order_id)::int AS order_count, count(DISTINCT l.order_id) FILTER (WHERE l.unpriced)::int AS unpriced_orders
       FROM costs l LEFT JOIN cost_codes c ON c.tenant_id = $1 AND c.id = l.cost_code_id
      GROUP BY c.id, c.code, c.name`,
    [tenantId, projectId],
  );
  return rows;
}
