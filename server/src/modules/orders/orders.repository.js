// Orders of one tenant (E4). The owner and Office Admin see all; a supervisor sees assigned projects only.
import { query } from '../../db/pool.js';
import { gstRateAt } from '../../lib/gst.js';

// Money is worked out by PostgreSQL in numeric, one line at a time, so every total matches its lines.
// GST is added on top, or taken out of a price that already includes it. A sent order keeps the rate of the day it was sent.
const LINES = `
  SELECT i.*, round(i.quantity * i.unit_price, 2) AS line_total,
         CASE WHEN i.price_includes_gst THEN round(i.quantity * i.unit_price, 2) - round(round(i.quantity * i.unit_price, 2) / (1 + g.rate / 100), 2)
              ELSE round(round(i.quantity * i.unit_price, 2) * g.rate / 100, 2) END AS line_gst
    FROM order_items i
    JOIN orders io ON io.tenant_id = i.tenant_id AND io.id = i.order_id
    CROSS JOIN LATERAL (SELECT ${gstRateAt('coalesce(io.sent_at, now())')} AS rate) g`;

const SELECT = `
  SELECT o.*, ${gstRateAt('coalesce(o.sent_at, now())')}::float8 AS gst_rate, o.sending_at > now() - interval '2 minutes' AS is_sending, p.status AS project_status, s.business_name AS supplier_name, s.email::text AS supplier_email, p.name AS project_name, cc.code AS cost_code, cc.name AS cost_code_name,
         p.street, p.suburb, rtrim(p.state) AS state, p.postcode, u.full_name AS created_by_name,
         r.full_name AS received_by_name, f.storage_path AS docket_path, t.*
    FROM orders o
    JOIN suppliers s ON s.tenant_id = o.tenant_id AND s.id = o.supplier_id
    JOIN projects p ON p.tenant_id = o.tenant_id AND p.id = o.project_id
    LEFT JOIN cost_codes cc ON cc.tenant_id = o.tenant_id AND cc.id = o.cost_code_id
    LEFT JOIN users u ON u.id = o.created_by
    LEFT JOIN users r ON r.id = o.received_by
    LEFT JOIN files f ON f.tenant_id = o.tenant_id AND f.id = o.docket_file_id AND f.deleted_at IS NULL
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS item_count,
             count(*) FILTER (WHERE l.unit_price IS NULL)::int AS unpriced_count,
             count(*) FILTER (WHERE l.received_quantity < l.quantity OR l.damaged_quantity > 0)::int AS problem_count,
             coalesce(sum(CASE WHEN l.price_includes_gst THEN l.line_total - l.line_gst ELSE l.line_total END), 0.00) AS subtotal,
             coalesce(sum(l.line_gst), 0.00) AS gst
        FROM (${LINES} WHERE i.tenant_id = o.tenant_id AND i.order_id = o.id) l
    ) t`;

function scope(auth, params) {
  if (['owner', 'office_admin'].includes(auth.role)) return '';
  params.push(auth.userId);
  return ` AND EXISTS (SELECT 1 FROM project_assignments pa
                        WHERE pa.project_id = o.project_id AND pa.user_id = $${params.length} AND pa.role_on_project = 'supervisor' AND pa.can_see_orders AND pa.status = 'active')`;
}

export async function listOrders(auth, { q, status, expected, limit, offset }) {
  const params = [auth.tenantId];
  let where = `o.tenant_id = $1${scope(auth, params)}`;
  if (status) {
    params.push(status);
    where += ` AND o.status = $${params.length}`;
  }
  if (expected) where += ` AND o.status IN ('sent', 'replied', 'confirmed', 'dispatched')`;
  if (q) {
    params.push(`%${q.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    where += ` AND lower(concat_ws(' ', 'po-' || lpad(o.order_number::text, greatest(4, length(o.order_number::text)), '0'), s.business_name, p.name)) LIKE $${params.length}`;
  }
  const order = expected ? 'o.deliver_on, o.order_number' : 'o.order_number DESC';
  params.push(limit + 1, offset);
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY ${order} LIMIT $${params.length - 1} OFFSET $${params.length}`, params);
  return rows;
}

export async function findOrder(auth, id, db = { query }) {
  const params = [auth.tenantId, id];
  const { rows } = await db.query(`${SELECT} WHERE o.tenant_id = $1 AND o.id = $2${scope(auth, params)}`, params);
  return rows[0] || null;
}

export async function lockOrder(db, auth, id) {
  await db.query('SELECT 1 FROM orders WHERE tenant_id = $1 AND id = $2 FOR UPDATE', [auth.tenantId, id]);
  return findOrder(auth, id, db);
}

export async function findItems(tenantId, orderId, db = { query }) {
  const { rows } = await db.query(`${LINES} WHERE i.tenant_id = $1 AND i.order_id = $2 ORDER BY i.sort_order`, [tenantId, orderId]);
  return rows;
}

export async function saveEmailDraft(db, tenantId, id, email) {
  await db.query('UPDATE orders SET email_to = $3, email_subject = $4, email_body = $5 WHERE tenant_id = $1 AND id = $2',
    [tenantId, id, email.to, email.subject, email.body]);
}

// True for the first caller only; the next one has to wait until it is finished
export async function claimSending(tenantId, id) {
  const { rowCount } = await query(
    `UPDATE orders SET sending_at = now()
      WHERE tenant_id = $1 AND id = $2 AND (sending_at IS NULL OR sending_at < now() - interval '2 minutes')`, [tenantId, id]);
  return rowCount > 0;
}

// True when it is time to look for replies again, at most once every 20 seconds per order
export async function claimCheck(tenantId, id) {
  const { rowCount } = await query(
    `UPDATE orders SET emails_checked_at = now()
      WHERE tenant_id = $1 AND id = $2 AND (emails_checked_at IS NULL OR emails_checked_at < now() - interval '20 seconds')`, [tenantId, id]);
  return rowCount > 0;
}

export async function setSending(db, tenantId, id, sending) {
  await db.query('UPDATE orders SET sending_at = CASE WHEN $3 THEN now() END WHERE tenant_id = $1 AND id = $2', [tenantId, id, sending]);
}

export async function setReminder(db, tenantId, id, date) {
  await db.query('UPDATE orders SET reminder_on = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, date]);
}

// Takes the reminder off the order before it is sent: it is better to miss one than to send it twice
export async function claimReminder(tenantId, id, today) {
  const { rowCount } = await query(
    `UPDATE orders SET reminder_on = NULL, sending_at = now()
      WHERE tenant_id = $1 AND id = $2 AND status = 'sent' AND reminder_on <= $3
        AND (sending_at IS NULL OR sending_at < now() - interval '2 minutes')`, [tenantId, id, today]);
  return rowCount > 0;
}

export async function markReminded(db, tenantId, id) {
  await db.query('UPDATE orders SET reminded_at = now(), sending_at = NULL WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
}

export async function markSent(db, tenantId, id) {
  await db.query(
    `UPDATE orders SET status = 'sent', sent_at = now(), sending_at = NULL, email_to = NULL, email_subject = NULL, email_body = NULL
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id],
  );
}

// True when this email was not in the order yet
export async function insertEmail(db, tenantId, orderId, e) {
  const { rows: [row] } = await db.query(
    `INSERT INTO order_emails (tenant_id, order_id, direction, provider, mailbox_user_id, provider_message_id, provider_thread_id, from_email, to_email, subject, body_text, rfc_message_id, attachment_names, sent_at, is_automatic)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, coalesce($14, now()), $15)
     ON CONFLICT (tenant_id, mailbox_user_id, provider_message_id) DO UPDATE SET rfc_message_id = coalesce(order_emails.rfc_message_id, excluded.rfc_message_id)
     RETURNING (xmax = 0) AS is_new`,
    [tenantId, orderId, e.direction, e.provider, e.mailboxUserId, e.messageId, e.threadId, e.from, e.to, e.subject, e.body, e.rfcId, e.files || [], e.sentAt, e.automatic || false],
  );
  return row.is_new;
}

// The supplier answered: only an order that was waiting for an answer changes
export async function markReplied(db, tenantId, id) {
  await db.query(`UPDATE orders SET status = 'replied' WHERE tenant_id = $1 AND id = $2 AND status = 'sent'`, [tenantId, id]);
}

export async function listEmails(tenantId, orderId) {
  const { rows } = await query(
    `SELECT e.*, u.full_name AS mailbox_name FROM order_emails e JOIN users u ON u.id = e.mailbox_user_id
      WHERE e.tenant_id = $1 AND e.order_id = $2 ORDER BY e.sent_at, e.id`, [tenantId, orderId]);
  return rows;
}

export async function findSender(auth) {
  const { rows } = await query(
    'SELECT u.full_name, u.phone, t.business_name FROM users u JOIN tenants t ON t.id = $1 WHERE u.id = $2', [auth.tenantId, auth.userId]);
  return rows[0];
}

export async function setStatus(db, tenantId, id, status) {
  await db.query('UPDATE orders SET status = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, status]);
}

// False unless the record covers exactly the items on the order
export async function saveDelivery(db, auth, id, { requestId, deliveredOn, docketFileId, notes, items }) {
  await db.query(
    `UPDATE orders SET status = 'delivered', delivered_on = $3, received_by = $4, delivery_notes = $5, docket_file_id = coalesce($6, docket_file_id),
            delivery_request_id = coalesce($7, gen_random_uuid())
      WHERE tenant_id = $1 AND id = $2`, [auth.tenantId, id, deliveredOn, auth.userId, notes, docketFileId, requestId ?? null]);
  const { rowCount } = await db.query(
    `UPDATE order_items i SET received_quantity = x.received, damaged_quantity = x.damaged
       FROM jsonb_to_recordset($3::jsonb) AS x("materialId" uuid, received numeric, damaged numeric)
      WHERE i.tenant_id = $1 AND i.order_id = $2 AND i.material_id = x."materialId"`,
    [auth.tenantId, id, JSON.stringify(items)]);
  const { rows: [{ n }] } = await db.query('SELECT count(*)::int AS n FROM order_items WHERE tenant_id = $1 AND order_id = $2', [auth.tenantId, id]);
  return rowCount === n && items.length === n;
}

// Who hears about an order: the office, and of the given people only those who may still open it
export async function orderPeople(db, tenantId, orderId, userIds = []) {
  const { rows } = await db.query(
    `SELECT m.user_id FROM memberships m
      WHERE m.tenant_id = $1 AND m.user_id = ANY($3::uuid[]) AND m.status = 'active' AND (m.role = 'owner' OR (m.role = 'office_admin' AND 'orders' = ANY(m.permissions))
         OR EXISTS (SELECT 1 FROM orders o JOIN project_assignments pa ON pa.project_id = o.project_id AND pa.user_id = m.user_id
                     WHERE o.id = $2 AND pa.role_on_project = 'supervisor' AND pa.status = 'active' AND pa.can_see_orders))`, [tenantId, orderId, userIds]);
  return rows.map((r) => r.user_id);
}

export async function hasAnswer(db, tenantId, id) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM order_emails WHERE tenant_id = $1 AND order_id = $2 AND direction = 'in' AND NOT is_automatic LIMIT 1`, [tenantId, id]);
  return rowCount > 0;
}

export async function updatePrices(db, tenantId, id, items) {
  const { rowCount } = await db.query(
    `UPDATE order_items i SET unit_price = x.unit_price, price_includes_gst = x.price_includes_gst
       FROM jsonb_to_recordset($3::jsonb) AS x(material_id uuid, unit_price numeric, price_includes_gst boolean)
      WHERE i.tenant_id = $1 AND i.order_id = $2 AND i.material_id = x.material_id`,
    [tenantId, id, JSON.stringify(items.map((i) => ({ material_id: i.materialId, unit_price: i.unitPrice, price_includes_gst: i.priceIncludesGst })))],
  );
  return rowCount;
}

// Both businesses as they appear on the purchase order
export async function findParties(tenantId, supplierId) {
  const { rows } = await query(
    `SELECT t.business_name, t.abn, t.business_address, s.business_name AS supplier_name, s.contact_name AS supplier_contact,
            s.email::text AS supplier_email, s.phone AS supplier_phone, s.abn AS supplier_abn, s.address AS supplier_address
       FROM tenants t JOIN suppliers s ON s.tenant_id = t.id
      WHERE t.id = $1 AND s.id = $2`,
    [tenantId, supplierId],
  );
  return rows[0];
}

// Updating the business's counter locks its row until we commit, so two people can never get the same number
export async function nextOrderNumber(db, tenantId) {
  const { rows } = await db.query(
    'UPDATE tenants SET last_order_number = last_order_number + 1 WHERE id = $1 RETURNING last_order_number',
    [tenantId],
  );
  return rows[0].last_order_number;
}

export async function insertOrder(db, auth, orderNumber, o) {
  const { rows } = await db.query(
    `INSERT INTO orders (tenant_id, created_by, order_number, supplier_id, project_id, deliver_on, time_of_day, notes, cost_code_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [auth.tenantId, auth.userId, orderNumber, o.supplierId, o.projectId, o.deliverOn, o.timeOfDay, o.notes, o.costCodeId],
  );
  return rows[0].id;
}

export async function updateOrder(db, tenantId, id, o) {
  await db.query(
    `UPDATE orders SET supplier_id = $3, project_id = $4, deliver_on = $5, time_of_day = $6, notes = $7, cost_code_id = $8,
            email_to = NULL, email_subject = NULL, email_body = NULL -- the saved email described the old order
      WHERE tenant_id = $1 AND id = $2`,
    [tenantId, id, o.supplierId, o.projectId, o.deliverOn, o.timeOfDay, o.notes, o.costCodeId],
  );
}

export async function deleteOrder(db, tenantId, id) {
  await db.query('DELETE FROM orders WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
}

export async function isActiveSupplier(db, tenantId, id) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM suppliers WHERE tenant_id = $1 AND id = $2 AND status = 'active' FOR SHARE`, [tenantId, id]);
  return rowCount > 0;
}

export async function isActiveCostCode(db, tenantId, id) {
  const { rowCount } = await db.query(
    `SELECT 1 FROM cost_codes WHERE tenant_id = $1 AND id = $2 AND status = 'active' FOR SHARE`, [tenantId, id]);
  return rowCount > 0;
}

export async function setCostCode(db, tenantId, id, costCodeId) {
  await db.query('UPDATE orders SET cost_code_id = $3 WHERE tenant_id = $1 AND id = $2', [tenantId, id, costCodeId]);
}

export async function findMaterials(db, tenantId, ids) {
  const { rows } = await db.query(
    `SELECT m.id, m.name, m.unit_price, m.price_includes_gst, m.status, t.unit
       FROM materials m JOIN item_types t ON t.tenant_id = m.tenant_id AND t.id = m.item_type_id
      WHERE m.tenant_id = $1 AND m.id = ANY($2::uuid[])`,
    [tenantId, ids],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

export async function replaceItems(db, tenantId, orderId, items) {
  await db.query('DELETE FROM order_items WHERE tenant_id = $1 AND order_id = $2', [tenantId, orderId]);
  await db.query(
    `INSERT INTO order_items (tenant_id, order_id, material_id, sort_order, name, unit, quantity, unit_price, price_includes_gst)
     SELECT $1, $2, x.material_id, x.sort_order, x.name, x.unit, x.quantity, x.unit_price, x.price_includes_gst
       FROM jsonb_to_recordset($3::jsonb) AS x(material_id uuid, sort_order int, name text, unit text, quantity numeric, unit_price numeric, price_includes_gst boolean)`,
    [tenantId, orderId, JSON.stringify(items)],
  );
}
