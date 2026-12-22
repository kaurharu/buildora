// Project budgets (CR-07). Every query filters by tenant_id; sums are done by PostgreSQL in numeric.
import { query } from '../../db/pool.js';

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
