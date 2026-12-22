// Invoices of one tenant (K1). The owner and Office Admin see all; a client sees the ones issued to them.
import { query } from '../../db/pool.js';
import { gstRateAt } from '../../lib/gst.js';

// A draft shows today's business details; an issued invoice shows what was fixed on the day it was issued.
// Every line is taxable, so GST is worked out once on the total (the ATO's "total invoice rule").
const SELECT = `
  SELECT i.id, i.tenant_id, i.project_id, i.client_id, i.status, i.due_on, i.notes, i.payment_details, i.invoice_number, i.issued_on, i.paid_on, i.cancelled_on, i.cancel_reason, i.created_at,
         r.gst_rate::float8 AS gst_rate, t.line_count, t.subtotal, g.gst, t.subtotal + g.gst AS total,
         coalesce(i.seller_name, b.business_name) AS seller_name,
         CASE WHEN i.status = 'draft' THEN b.abn ELSE i.seller_abn END AS seller_abn,
         CASE WHEN i.status = 'draft' THEN b.business_address ELSE i.seller_address END AS seller_address,
         coalesce(i.buyer_name, u.full_name) AS buyer_name, coalesce(i.job_name, p.name) AS job_name,
         CASE WHEN i.status = 'draft' THEN concat_ws(', ', p.street, p.suburb, nullif(concat_ws(' ', rtrim(p.state), p.postcode), '')) ELSE i.job_address END AS job_address,
         p.status AS project_status, u.email::text AS client_email, u.phone AS client_phone, m.status AS client_status
    FROM invoices i
    JOIN tenants b ON b.id = i.tenant_id
    JOIN projects p ON p.tenant_id = i.tenant_id AND p.id = i.project_id
    JOIN users u ON u.id = i.client_id
    JOIN memberships m ON m.user_id = i.client_id AND m.tenant_id = i.tenant_id
    CROSS JOIN LATERAL (SELECT coalesce(i.gst_rate, CASE WHEN b.gst_registered THEN ${gstRateAt('now()')} ELSE 0 END)::numeric AS gst_rate) r
    CROSS JOIN LATERAL (SELECT count(*)::int AS line_count, coalesce(sum(amount), 0.00) AS subtotal FROM invoice_lines WHERE tenant_id = i.tenant_id AND invoice_id = i.id) t
    CROSS JOIN LATERAL (SELECT round(t.subtotal * r.gst_rate / 100, 2) AS gst) g`;

function scope(auth, params) {
  if (auth.role !== 'client') return '';
  params.push(auth.userId);
  return ` AND i.client_id = $${params.length} AND i.status <> 'draft'`;
}

export async function listInvoices(auth, { q, status, limit, offset }) {
  const params = [auth.tenantId];
  let where = `i.tenant_id = $1${scope(auth, params)}`;
  if (status) {
    params.push(status);
    where += ` AND i.status = $${params.length}`;
  }
  if (q) {
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', 'inv-' || lpad(i.invoice_number::text, greatest(4, length(i.invoice_number::text)), '0'), coalesce(i.job_name, p.name), coalesce(i.buyer_name, u.full_name))) LIKE $${params.length}`;
  }
  params.push(limit + 1, offset);
  // Drafts first, then the newest number
  const { rows } = await query(
    `${SELECT} WHERE ${where} ORDER BY i.invoice_number DESC NULLS FIRST, i.created_at DESC, i.id LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findInvoice(auth, id, db = { query }) {
  const params = [auth.tenantId, id];
  const { rows } = await db.query(`${SELECT} WHERE i.tenant_id = $1 AND i.id = $2${scope(auth, params)}`, params);
  return rows[0] || null;
}

export async function lockInvoice(db, auth, id) {
  await db.query('SELECT 1 FROM invoices WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, id]);
  return findInvoice(auth, id, db);
}

export async function findLines(tenantId, invoiceId, db = { query }) {
  const { rows } = await db.query(
    'SELECT description, amount FROM invoice_lines WHERE tenant_id = $1 AND invoice_id = $2 ORDER BY sort_order', [tenantId, invoiceId]);
  return rows;
}

// The clients on a project's team who can still sign in
export async function projectClients(db, tenantId, projectId) {
  const { rows } = await db.query(
    `SELECT u.id, u.full_name AS "fullName" FROM project_assignments pa
       JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active'
       JOIN users u ON u.id = pa.user_id
      WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.role_on_project = 'client' ORDER BY u.full_name`,
    [tenantId, projectId],
  );
  return rows;
}

// Without GST, to compare with the contract price
export async function invoicedAmount(tenantId, projectId) {
  const { rows } = await query(
    `SELECT coalesce(sum(l.amount), 0.00) AS amount FROM invoices i JOIN invoice_lines l ON l.tenant_id = i.tenant_id AND l.invoice_id = i.id
      WHERE i.tenant_id = $1 AND i.project_id = $2 AND i.status IN ('issued', 'paid')`, [tenantId, projectId]);
  return rows[0].amount;
}

// How to pay is usually the same each time, so a new invoice starts with the last one's
export async function lastPaymentDetails(tenantId) {
  const { rows } = await query(
    'SELECT payment_details FROM invoices WHERE tenant_id = $1 AND payment_details IS NOT NULL ORDER BY created_at DESC LIMIT 1', [tenantId]);
  return rows[0]?.payment_details ?? null;
}

const values = (i) => [i.projectId, i.clientId, i.dueOn, i.notes, i.paymentDetails];

export async function insertInvoice(db, auth, input) {
  const { rows } = await db.query(
    `INSERT INTO invoices (tenant_id, created_by, project_id, client_id, due_on, notes, payment_details) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [auth.tenantId, auth.userId, ...values(input)],
  );
  return rows[0].id;
}

export async function updateInvoice(db, tenantId, id, input) {
  await db.query(
    `UPDATE invoices SET project_id = $3, client_id = $4, due_on = $5, notes = $6, payment_details = $7 WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, ...values(input)],
  );
}

export async function replaceLines(db, tenantId, invoiceId, lines) {
  await db.query('DELETE FROM invoice_lines WHERE tenant_id = $1 AND invoice_id = $2', [tenantId, invoiceId]);
  await db.query(
    `INSERT INTO invoice_lines (tenant_id, invoice_id, sort_order, description, amount)
     SELECT $1, $2, x.sort_order, x.description, x.amount FROM jsonb_to_recordset($3::jsonb) AS x(sort_order int, description text, amount numeric)`,
    [tenantId, invoiceId, JSON.stringify(lines.map((l, n) => ({ ...l, sort_order: n + 1 })))],
  );
}

// Locks the business's counter until we commit: numbers have no gaps and no doubles
export async function nextNumber(db, tenantId) {
  const { rows } = await db.query('UPDATE tenants SET last_invoice_number = last_invoice_number + 1 WHERE id = $1 RETURNING last_invoice_number', [tenantId]);
  return rows[0].last_invoice_number;
}

// i: the draft as it looks now. Everything on the paper is fixed here.
export async function markIssued(db, i, number, issuedOn) {
  await db.query(
    `UPDATE invoices SET status = 'issued', invoice_number = $3, issued_on = $4, gst_rate = $5, seller_name = $6, seller_abn = $7, seller_address = $8,
            buyer_name = $9, job_name = $10, job_address = $11
      WHERE tenant_id = $1 AND id = $2`,
    [i.tenant_id, i.id, number, issuedOn, i.gst_rate, i.seller_name, i.seller_abn, i.seller_address, i.buyer_name, i.job_name, i.job_address || null],
  );
}

// Only the state changes; everything on the paper stays as it was issued
export async function setState(db, tenantId, id, { status, paidOn = null, cancelledOn = null, cancelReason = null }) {
  await db.query('UPDATE invoices SET status = $3, paid_on = $4, cancelled_on = $5, cancel_reason = $6 WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, status, paidOn, cancelledOn, cancelReason]);
}

export async function deleteInvoice(db, tenantId, id) {
  await db.query('DELETE FROM invoices WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
}
