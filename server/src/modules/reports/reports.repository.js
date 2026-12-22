// The money of every project of one tenant in one query (1.12). All amounts are without GST.
import { query } from '../../db/pool.js';
import { orderCosts } from '../budgets/budgets.repository.js';

// Each part is added up on its own first, so joining them can never count an amount twice
export async function projectMoney(tenantId, today) {
  const { rows } = await query(
    `WITH ${orderCosts('o.tenant_id = $1')}, spent AS (
       SELECT project_id, sum(cost) AS committed, sum(cost) FILTER (WHERE delivered) AS actual,
              count(DISTINCT order_id) FILTER (WHERE unpriced)::int AS unpriced_orders
         FROM costs GROUP BY project_id
     ), changes AS (
       SELECT project_id, sum(cost_amount) AS cost, sum(price_amount) AS price
         FROM variations WHERE tenant_id = $1 AND status = 'approved' GROUP BY project_id
     ), billed AS (
       SELECT i.project_id, sum(l.amount) AS invoiced, sum(l.amount) FILTER (WHERE i.status = 'paid') AS paid,
              sum(l.amount) FILTER (WHERE i.status = 'issued' AND i.due_on < $2) AS overdue
         FROM invoices i JOIN invoice_lines l ON l.tenant_id = i.tenant_id AND l.invoice_id = i.id
        WHERE i.tenant_id = $1 AND i.status IN ('issued', 'paid') GROUP BY i.project_id
     )
     SELECT p.id, b.target_amount + coalesce(c.cost, 0) AS target, b.contract_price + coalesce(c.price, 0) AS contract_price,
            coalesce(s.committed, 0.00) AS committed, coalesce(s.actual, 0.00) AS actual, coalesce(s.unpriced_orders, 0) AS unpriced_orders,
            coalesce(d.invoiced, 0.00) AS invoiced, coalesce(d.paid, 0.00) AS paid, coalesce(d.overdue, 0.00) AS overdue
       FROM projects p
       LEFT JOIN project_budgets b ON b.tenant_id = p.tenant_id AND b.project_id = p.id
       LEFT JOIN changes c ON c.project_id = p.id
       LEFT JOIN spent s ON s.project_id = p.id
       LEFT JOIN billed d ON d.project_id = p.id
      WHERE p.tenant_id = $1`,
    [tenantId, today],
  );
  return rows;
}
