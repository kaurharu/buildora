// Quotes of one tenant (1.19, B2). Money is worked out by PostgreSQL in numeric.
import { query } from '../../db/pool.js';
import { gstRateAt } from '../../lib/gst.js';

// Price of a line: its cost plus the markup, rounded to the cent. The total is the sum of the prices the client sees.
const LINE_PRICE = 'round(l.cost_amount * (100 + q.markup_pct) / 100, 2)';

// A draft follows today's GST rule; a sent quote keeps the rate it was sent with
const SELECT = `
  SELECT q.*, q.markup_pct::float8 AS markup_pct, r.gst_rate::float8 AS gst_rate, m.full_name AS client_name, u.email::text AS client_email, m.phone AS client_phone,
         b.business_name, b.abn AS business_abn, b.business_address, st.name AS stage_template_name, sp.name AS spec_template_name, fp.name AS for_project_name,
         m.status AS client_status, t.line_count, t.cost_total, t.subtotal, g.gst, t.subtotal + g.gst AS total, t.subtotal - t.cost_total AS profit
    FROM quotes q
    JOIN tenants b ON b.id = q.tenant_id
    JOIN users u ON u.id = q.client_id
    JOIN client_profiles m ON m.user_id = q.client_id AND m.tenant_id = q.tenant_id
    LEFT JOIN stage_templates st ON st.tenant_id = q.tenant_id AND st.id = q.stage_template_id
    LEFT JOIN spec_templates sp ON sp.tenant_id = q.tenant_id AND sp.id = q.spec_template_id
    LEFT JOIN projects fp ON fp.tenant_id = q.tenant_id AND fp.id = q.for_project_id
    CROSS JOIN LATERAL (SELECT coalesce(q.gst_rate, CASE WHEN b.gst_registered THEN ${gstRateAt('now()')} ELSE 0 END)::numeric AS gst_rate) r
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS line_count, coalesce(sum(l.cost_amount), 0.00) AS cost_total, coalesce(sum(${LINE_PRICE}), 0.00) AS subtotal
        FROM quote_lines l WHERE l.tenant_id = q.tenant_id AND l.quote_id = q.id
    ) t
    CROSS JOIN LATERAL (SELECT round(t.subtotal * r.gst_rate / 100, 2) AS gst) g`;

export async function listQuotes(tenantId, { q, status, limit, offset }) {
  const params = [tenantId];
  let where = 'q.tenant_id = $1';
  if (status) {
    params.push(status);
    where += ` AND q.status = $${params.length}`;
  }
  if (q) {
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', 'q-' || lpad(q.quote_number::text, greatest(4, length(q.quote_number::text)), '0'), q.title, m.full_name)) LIKE $${params.length}`;
  }
  params.push(limit + 1, offset);
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY q.quote_number DESC LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findQuote(tenantId, id, db = { query }) {
  const { rows } = await db.query(`${SELECT} WHERE q.tenant_id = $1 AND q.id = $2`, [tenantId, id]);
  return rows[0] || null;
}

export async function lockQuote(db, tenantId, id) {
  await db.query('SELECT 1 FROM quotes WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [tenantId, id]);
  return findQuote(tenantId, id, db);
}

export async function findLines(tenantId, quoteId, db = { query }) {
  const { rows } = await db.query(
    `SELECT l.description, l.cost_code_id, l.cost_amount, ${LINE_PRICE} AS price, c.code, c.name AS code_name
       FROM quote_lines l
       JOIN quotes q ON q.tenant_id = l.tenant_id AND q.id = l.quote_id
       LEFT JOIN cost_codes c ON c.tenant_id = l.tenant_id AND c.id = l.cost_code_id
      WHERE l.tenant_id = $1 AND l.quote_id = $2 ORDER BY l.sort_order`,
    [tenantId, quoteId],
  );
  return rows;
}

export async function isActiveClient(db, tenantId, userId) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM client_profiles WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' FOR SHARE`, [tenantId, userId]);
  return rowCount > 0;
}

export async function activeCodes(db, tenantId, ids) {
  const { rows } = await db.query(
    `SELECT id FROM cost_codes WHERE tenant_id = $1 AND id = ANY($2::uuid[]) AND status = 'active' FOR SHARE`, [tenantId, ids]);
  return new Set(rows.map((r) => r.id));
}

export async function hasStageTemplate(db, tenantId, id) {
  const { rowCount } = await db.query('SELECT 1 FROM stage_templates WHERE tenant_id = $1 AND id = $2 FOR SHARE', [tenantId, id]);
  return rowCount > 0;
}

export async function hasSpecTemplate(db, tenantId, id) {
  const { rowCount } = await db.query('SELECT 1 FROM spec_templates WHERE tenant_id = $1 AND id = $2 FOR SHARE', [tenantId, id]);
  return rowCount > 0;
}

// The project a quote is written for. hasClient: this client still follows it.
export async function lockProjectOf(db, tenantId, projectId, clientId) {
  const { rows } = await db.query(
    `SELECT p.id, p.name, p.street, p.suburb, rtrim(p.state) AS state, p.postcode, p.start_date, p.target_end_date, p.status,
            EXISTS (SELECT 1 FROM project_assignments a WHERE a.project_id = p.id AND a.user_id = $3 AND a.role_on_project = 'client' AND a.status = 'active') AS "hasClient"
       FROM projects p WHERE p.tenant_id = $1 AND p.id = $2 FOR UPDATE OF p`, [tenantId, projectId, clientId]);
  return rows[0] || null;
}

// A quote for a project shows the address and dates the project has at that moment
export async function setSite(db, tenantId, id, p) {
  await db.query('UPDATE quotes SET street = $3, suburb = $4, state = $5, postcode = $6, start_date = $7, target_end_date = $8 WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, p.street, p.suburb, p.state, p.postcode, p.startDate, p.targetEndDate]);
}

export async function setProjectEnd(db, tenantId, projectId, date) {
  await db.query('UPDATE projects SET target_end_date = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, projectId, date]);
}

// Extra work on top of a budget: the target and its cost codes grow. Without a contract price there is still none.
export async function addToBudget(db, tenantId, projectId, { targetAmount, contractPrice, lines }) {
  await db.query('UPDATE project_budgets SET target_amount = target_amount + $3, contract_price = contract_price + $4 WHERE tenant_id = $1 AND project_id = $2',
    [tenantId, projectId, targetAmount, contractPrice]);
  await db.query(
    `INSERT INTO budget_lines (tenant_id, project_id, cost_code_id, target_amount)
     SELECT $1, $2, x."costCodeId", x."targetAmount" FROM jsonb_to_recordset($3::jsonb) AS x("costCodeId" uuid, "targetAmount" numeric)
     ON CONFLICT (project_id, cost_code_id) DO UPDATE SET target_amount = budget_lines.target_amount + excluded.target_amount`,
    [tenantId, projectId, JSON.stringify(lines)]);
}

// The quote's title, site and dates, with its client already on the team
export async function insertProject(db, q) {
  const { rows } = await db.query(
    `INSERT INTO projects (tenant_id, name, street, suburb, state, postcode, start_date, target_end_date, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [q.tenant_id, q.title, q.street, q.suburb, q.state, q.postcode, q.start_date, q.target_end_date, q.created_by],
  );
  await db.query(
    `INSERT INTO project_assignments (tenant_id, project_id, user_id, role_on_project, created_by) VALUES ($1, $2, $3, 'client', $4)`,
    [q.tenant_id, rows[0].id, q.client_id, q.created_by],
  );
  return rows[0].id;
}

// Several lines may share a cost code; a line without one stays in the "not split yet" part of the budget
export async function costPerCode(db, tenantId, quoteId) {
  const { rows } = await db.query(
    `SELECT cost_code_id AS "costCodeId", sum(cost_amount) AS "targetAmount" FROM quote_lines
      WHERE tenant_id = $1 AND quote_id = $2 AND cost_code_id IS NOT NULL GROUP BY cost_code_id`, [tenantId, quoteId]);
  return rows;
}

export async function setProject(db, tenantId, id, projectId) {
  await db.query('UPDATE quotes SET project_id = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, projectId]);
}

// Locks the business's counter until we commit, so two people can never get the same number
export async function nextNumber(db, tenantId) {
  const { rows } = await db.query('UPDATE tenants SET last_quote_number = last_quote_number + 1 WHERE id = $1 RETURNING last_quote_number', [tenantId]);
  return rows[0].last_quote_number;
}

const values = (q) => [q.clientId, q.title, q.street, q.suburb, q.state, q.postcode, q.startDate, q.targetEndDate, q.validUntil, q.notes, q.markupPct, q.stageTemplateId, q.specTemplateId, q.forProjectId, q.ownDates, q.replacesBudget];

export async function insertQuote(db, auth, number, q) {
  const { rows } = await db.query(
    `INSERT INTO quotes (tenant_id, created_by, quote_number, client_id, title, street, suburb, state, postcode, start_date, target_end_date, valid_until, notes, markup_pct, stage_template_id, spec_template_id, for_project_id, own_dates, replaces_budget)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19) RETURNING id`,
    [auth.tenantId, auth.userId, number, ...values(q)],
  );
  return rows[0].id;
}

export async function updateQuote(db, tenantId, id, q) {
  await db.query(
    `UPDATE quotes SET client_id = $3, title = $4, street = $5, suburb = $6, state = $7, postcode = $8, start_date = $9,
            target_end_date = $10, valid_until = $11, notes = $12, markup_pct = $13, stage_template_id = $14, spec_template_id = $15,
            for_project_id = $16, own_dates = $17, replaces_budget = $18
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, ...values(q)],
  );
}

export async function replaceLines(db, tenantId, quoteId, lines) {
  await db.query('DELETE FROM quote_lines WHERE tenant_id = $1 AND quote_id = $2', [tenantId, quoteId]);
  await db.query(
    `INSERT INTO quote_lines (tenant_id, quote_id, sort_order, description, cost_code_id, cost_amount)
     SELECT $1, $2, x.sort_order, x.description, x."costCodeId", x."costAmount"
       FROM jsonb_to_recordset($3::jsonb) AS x(sort_order int, description text, "costCodeId" uuid, "costAmount" numeric)`,
    [tenantId, quoteId, JSON.stringify(lines.map((l, i) => ({ ...l, sort_order: i + 1 })))],
  );
}

// The rate is fixed here: from now on this quote never changes by itself
export async function markSent(db, tenantId, id, gstRate) {
  await db.query(`UPDATE quotes SET status = 'sent', sent_at = now(), gst_rate = $3 WHERE tenant_id = $1 AND id = $2`, [tenantId, id, gstRate]);
}

export async function backToDraft(db, tenantId, id) {
  await db.query(
    `UPDATE quotes SET status = 'draft', sent_at = NULL, gst_rate = NULL, decided_at = NULL, decline_reason = NULL
      WHERE tenant_id = $1 AND id = $2`, [tenantId, id]);
}

export async function setDecision(db, tenantId, id, status, reason) {
  await db.query('UPDATE quotes SET status = $3, decline_reason = $4, decided_at = now() WHERE tenant_id = $1 AND id = $2', [tenantId, id, status, reason]);
}

export async function listForClient(tenantId, clientId) {
  const { rows } = await query(
    `${SELECT} WHERE q.tenant_id = $1 AND q.client_id = $2 AND q.status <> 'draft' ORDER BY q.sent_at DESC LIMIT 200`, [tenantId, clientId]);
  return rows;
}

export async function deleteQuote(db, tenantId, id) {
  await db.query('DELETE FROM quotes WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
}
