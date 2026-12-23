import { withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { nextPage } from '../../lib/paging.js';
import { storage } from '../../lib/storage.js';
import { findProject } from '../projects/projects.repository.js';
import * as repo from './orders.repository.js';
import { purchaseOrderPdf } from './purchaseOrderPdf.js';

export const STATUSES = ['draft', 'sent', 'replied', 'confirmed', 'dispatched', 'delivered'];
export const orderNumberText = (n) => `PO-${String(n).padStart(4, '0')}`;

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'order', ...entry });

// "1250.50" + "125.05" without floating point: add whole cents
const cents = (text) => Math.round(Number(text) * 100);
const addMoney = (a, b) => ((cents(a) + cents(b)) / 100).toFixed(2);

const EXPECTED = ['sent', 'replied', 'confirmed', 'dispatched'];

const costCodeText = (r) => (r.cost_code_id ? `${r.cost_code} ${r.cost_code_name}` : null);

export function orderView(r, items) {
  return {
    id: r.id,
    number: orderNumberText(r.order_number),
    status: r.status,
    supplierId: r.supplier_id,
    supplierName: r.supplier_name,
    supplierEmail: r.supplier_email,
    projectId: r.project_id,
    projectName: r.project_name,
    costCodeId: r.cost_code_id,
    costCode: costCodeText(r),
    deliveryAddress: [r.street, [r.suburb, r.state, r.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null,
    deliverOn: r.deliver_on,
    timeOfDay: r.time_of_day,
    notes: r.notes,
    createdByName: r.created_by_name,
    createdAt: r.created_at,
    sentAt: r.sent_at,
    overdue: EXPECTED.includes(r.status) && r.deliver_on < todayLocal(),
    deliveredOn: r.delivered_on,
    deliveryRequestId: r.delivery_request_id,
    receivedByName: r.received_by_name,
    deliveryNotes: r.delivery_notes,
    problemCount: r.status === 'delivered' ? r.problem_count : 0,
    reminderOn: r.status === 'sent' ? r.reminder_on : null,
    itemCount: r.item_count,
    unpricedCount: r.unpriced_count,
    subtotal: r.subtotal, // without GST
    gstRate: r.gst_rate,
    gst: r.gst,
    total: addMoney(r.subtotal, r.gst),
    ...(items && {
      items: items.map((i) => ({
        materialId: i.material_id, name: i.name, unit: i.unit, quantity: i.quantity,
        unitPrice: i.unit_price, priceIncludesGst: i.price_includes_gst, lineTotal: i.line_total,
        received: i.received_quantity, damaged: i.damaged_quantity,
      })),
    }),
  };
}

export async function list(auth, filters) {
  const { rows, hasMore } = nextPage(await repo.listOrders(auth, filters), filters.limit);
  return { items: rows.map((r) => orderView(r)), hasMore };
}

export async function get(auth, id) {
  const order = await repo.findOrder(auth, id);
  if (!order) throw errors.notFound('Order');
  const view = orderView(order, await repo.findItems(auth.tenantId, id));
  view.docketUrl = order.docket_path ? await docketUrl(order.docket_path) : null;
  return view;
}

// If storage is down the order still opens, just without its photo
async function docketUrl(path) {
  try {
    return await storage.signedUrl(path);
  } catch (err) {
    console.error(`Docket photo: ${err.message}`);
    return null;
  }
}

// Drawn fresh each time, so it always matches the order on screen
export async function pdf(auth, id) {
  return drawPdf(auth, await get(auth, id));
}

export async function drawPdf(auth, order) {
  const p = await repo.findParties(auth.tenantId, order.supplierId);
  const file = await purchaseOrderPdf({
    order,
    issuedOn: todayLocal(order.sentAt ? new Date(order.sentAt) : undefined),
    from: { businessName: p.business_name, abn: p.abn, address: p.business_address },
    to: { businessName: p.supplier_name, abn: p.supplier_abn, contactName: p.supplier_contact, email: p.supplier_email, phone: p.supplier_phone, address: p.supplier_address },
  });
  return { fileName: `${order.number}.pdf`, file };
}

// No cost code, the one it already had, or an active one
const usableCostCode = async (db, auth, id, current) => !id || id === current || repo.isActiveCostCode(db, auth.tenantId, id);

// A supervisor orders only for the projects the employer opened for them
const orderProject = async (auth, projectId) =>
  (auth.role === 'supervisor' && !auth.orderProjectIds.includes(projectId) ? null : findProject(auth, projectId));

// Everything the form chose must belong to this business and be usable. What a draft already had may stay.
async function checkInput(db, auth, input, project, before = {}) {
  const fields = {};
  if (input.supplierId !== before.supplier_id && !(await repo.isActiveSupplier(db, auth.tenantId, input.supplierId))) {
    fields.supplierId = 'Choose a supplier from your list';
  }
  if (!project) fields.projectId = 'Choose a project from your list';
  else if (project.status === 'closed') fields.projectId = 'This project is closed. Choose another one.';
  if (!(await usableCostCode(db, auth, input.costCodeId, before.cost_code_id))) fields.costCodeId = 'Choose a cost code from your list';
  if (input.deliverOn !== before.deliver_on && input.deliverOn < todayLocal()) fields.deliverOn = 'Choose today or a later date';
  if (Object.keys(fields).length) throw errors.validation(fields);
}

// Copies today's name, unit and price of each material into the order
async function buildItems(db, auth, inputItems, currentItems = []) {
  const materials = await repo.findMaterials(db, auth.tenantId, inputItems.map((i) => i.materialId));
  const current = new Map(currentItems.map((i) => [i.material_id, i]));
  return inputItems.map((item, index) => {
    const material = materials.get(item.materialId);
    // An archived material keeps the price it had when it was added to this draft
    const source = material?.status === 'active' ? material : current.get(item.materialId);
    if (!source) throw errors.validation({ items: 'One of the materials is no longer in your library. Untick it and try again.' });
    return {
      material_id: item.materialId, sort_order: index + 1, name: source.name, unit: source.unit, quantity: item.quantity,
      unit_price: source.unit_price, price_includes_gst: source.price_includes_gst,
    };
  });
}

const itemsForAudit = (items) => items.map((i) => `${Number(i.quantity)} ${i.unit} ${i.name}`).join(', ');

export async function create(auth, input) {
  const project = await orderProject(auth, input.projectId);
  const id = await withTransaction(async (db) => {
    await checkInput(db, auth, input, project);
    const items = await buildItems(db, auth, input.items);
    const number = await repo.nextOrderNumber(db, auth.tenantId);
    const newId = await repo.insertOrder(db, auth, number, input);
    await repo.replaceItems(db, auth.tenantId, newId, items);
    await audit(db, auth, { action: 'create', entityId: newId, summary: `Created order ${orderNumberText(number)}`,
      after: { deliverOn: input.deliverOn, items: itemsForAudit(items) } });
    return newId;
  });
  return get(auth, id);
}

export async function lockDraft(db, auth, id) {
  const order = await repo.lockOrder(db, auth, id);
  if (!order) throw errors.notFound('Order');
  if (order.status !== 'draft') throw businessRule('ORDER_SENT', 'This order has been sent, so it can no longer be changed.');
  if (order.is_sending) throw businessRule('ORDER_SENDING', 'This order is being sent right now. Refresh in a moment.');
  return order;
}

export async function update(auth, id, input) {
  const project = await orderProject(auth, input.projectId);
  await withTransaction(async (db) => {
    const before = await lockDraft(db, auth, id);
    await checkInput(db, auth, input, project, before);
    const oldItems = await repo.findItems(auth.tenantId, id, db);
    const items = await buildItems(db, auth, input.items, oldItems);
    await repo.updateOrder(db, auth.tenantId, id, input);
    await repo.replaceItems(db, auth.tenantId, id, items);
    const after = await repo.findOrder(auth, id, db);
    const facts = (o, list) => ({ supplier: o.supplier_name, project: o.project_name, costCode: costCodeText(o), deliverOn: o.deliver_on, timeOfDay: o.time_of_day, notes: o.notes, items: itemsForAudit(list) });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed order ${orderNumberText(before.order_number)}`,
      before: facts(before, oldItems), after: facts(after, items) });
  });
  return get(auth, id);
}

// The pipeline (2.17). Each step is allowed only from the one before it; Delivered comes from delivery.service.js.
const STEPS = {
  confirm: { from: ['sent', 'replied'], to: () => 'confirmed', refuse: 'Only a sent order can be confirmed.' },
  dispatch: { from: ['confirmed'], to: () => 'dispatched', refuse: 'Confirm the order before marking it dispatched.' },
  undo: {
    from: ['confirmed', 'dispatched', 'delivered'],
    to: async (db, auth, order) => {
      // What was recorded stays on the order, ready to be corrected and saved again
      if (order.status === 'delivered') return 'dispatched';
      if (order.status === 'dispatched') return 'confirmed';
      return (await repo.hasAnswer(db, auth.tenantId, order.id)) ? 'replied' : 'sent';
    },
    refuse: 'There is no step to undo.',
  },
};

export async function move(auth, id, action) {
  const step = STEPS[action];
  await withTransaction(async (db) => {
    const order = await repo.lockOrder(db, auth, id);
    if (!order) throw errors.notFound('Order');
    if (!step.from.includes(order.status)) throw businessRule('WRONG_STATUS', step.refuse);
    const status = await step.to(db, auth, order);
    await repo.setStatus(db, auth.tenantId, id, status);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Order ${orderNumberText(order.order_number)}: ${order.status} to ${status}`,
      before: { status: order.status }, after: { status } });
  });
  return get(auth, id);
}

// The price agreed with the supplier. It changes this order only, never the materials library.
export async function updatePrices(auth, id, { items }) {
  await withTransaction(async (db) => {
    const order = await repo.lockOrder(db, auth, id);
    if (!order) throw errors.notFound('Order');
    if (!EXPECTED.includes(order.status)) {
      throw businessRule('WRONG_STATUS', order.status === 'draft' ? 'Edit the draft instead.' : 'This order is finished, so its prices are fixed.');
    }
    if ((await repo.updatePrices(db, auth.tenantId, id, items)) !== items.length) throw errors.validation({ items: 'One of the items is not on this order.' });
    const after = await repo.findOrder(auth, id, db);
    const total = (o) => ({ total: addMoney(o.subtotal, o.gst) });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the agreed prices of order ${orderNumberText(order.order_number)}`,
      before: total(order), after: total(after) });
  });
  return get(auth, id);
}

// The cost code is our own bookkeeping, so it may change at any step, even after the order was delivered
export async function setCostCode(auth, id, costCodeId) {
  await withTransaction(async (db) => {
    const order = await repo.lockOrder(db, auth, id);
    if (!order) throw errors.notFound('Order');
    if (order.project_status === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
    if (order.cost_code_id === costCodeId) return;
    if (!(await usableCostCode(db, auth, costCodeId, order.cost_code_id))) throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
    await repo.setCostCode(db, auth.tenantId, id, costCodeId);
    const after = await repo.findOrder(auth, id, db);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the cost code of order ${orderNumberText(order.order_number)}`,
      before: { costCode: costCodeText(order) }, after: { costCode: costCodeText(after) } });
  });
  return get(auth, id);
}

export async function cancelReminder(auth, id) {
  await withTransaction(async (db) => {
    const order = await repo.lockOrder(db, auth, id);
    if (!order) throw errors.notFound('Order');
    if (!order.reminder_on) return;
    await repo.setReminder(db, auth.tenantId, id, null);
    await audit(db, auth, { action: 'update', entityId: id, summary: `Cancelled the reminder for order ${orderNumberText(order.order_number)}`,
      before: { reminderOn: order.reminder_on }, after: { reminderOn: null } });
  });
  return get(auth, id);
}

export async function remove(auth, id) {
  await withTransaction(async (db) => {
    const order = await lockDraft(db, auth, id);
    await repo.deleteOrder(db, auth.tenantId, id);
    await audit(db, auth, { action: 'delete', entityId: id, summary: `Deleted draft order ${orderNumberText(order.order_number)}`,
      before: { supplier: order.supplier_name, project: order.project_name } });
  });
}
