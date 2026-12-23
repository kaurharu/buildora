// What arrived on site (E8): how much of each item, what was damaged, and a photo of the docket.
// Recording it again replaces the first record, for example when the missing items arrive later.
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { notify, officeIds } from '../../lib/notify.js';
import { storage, storagePath, extensionFor, MAX_FILE_BYTES } from '../../lib/storage.js';
import { PICTURE_TYPES } from '../materials/materials.schemas.js';
import * as repo from './orders.repository.js';
import { get, orderNumberText } from './orders.service.js';

const quantityText = (q) => String(Number(q));

function checkSent(order) {
  if (!order) throw errors.notFound('Order');
  if (order.status === 'draft') throw businessRule('WRONG_STATUS', 'Send the order before recording its delivery.');
}

// The database is already correct by now, so a failed clean-up must not fail the request
async function removeFromStorage(path) {
  try {
    await storage.remove(path);
  } catch (err) {
    console.error(`Old docket photo was not removed: ${err.message}`);
  }
}

// Step one of the usual upload; saving the delivery is the confirmation
export async function startDocket(auth, id, input) {
  checkSent(await repo.findOrder(auth, id));
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'order', entityId: id, fileId, ext });
  await query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, $2, 'order', $3, 'photo', $4, $5, $6, $7, $8)`,
    [fileId, auth.tenantId, id, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId],
  );
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, contentType: input.mimeType } };
}

// The photo must be one this person just uploaded for this order, and it must really be there
async function checkDocket(auth, id, fileId) {
  const { rows: [file] } = await query(
    `SELECT storage_path FROM files
      WHERE tenant_id = $1 AND id = $2 AND entity_type = 'order' AND entity_id = $3 AND uploaded_by = $4 AND deleted_at IS NULL`,
    [auth.tenantId, fileId, id, auth.userId],
  );
  if (!file) throw errors.notFound('File');
  const stored = await storage.info(file.storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The docket photo has not arrived yet. Please try again.');
  if (stored.size > MAX_FILE_BYTES || !PICTURE_TYPES.includes(stored.contentType)) {
    await removeFromStorage(file.storage_path);
    throw businessRule('NOT_A_PICTURE', 'Choose a JPEG, PNG or WebP picture up to 10 MB.');
  }
  return stored.size;
}

// "Short 20 m 90x45 pine (100 of 120)" and "Damaged 2 roll Bracing strap"
function problemsOf(items) {
  return items.flatMap((i) => {
    const short = (Math.round(i.quantity * 100) - Math.round(i.received_quantity * 100)) / 100;
    return [
      short > 0 && `Short ${short} ${i.unit} ${i.name} (${quantityText(i.received_quantity)} of ${quantityText(i.quantity)})`,
      i.damaged_quantity > 0 && `Damaged ${quantityText(i.damaged_quantity)} ${i.unit} ${i.name}`,
    ].filter(Boolean);
  });
}

export async function record(auth, id, input) {
  if (input.deliveredOn > todayLocal()) throw errors.validation({ deliveredOn: 'Choose today or an earlier date' });
  checkSent(await repo.findOrder(auth, id)); // before asking storage about the photo
  const docketSize = input.docketFileId ? await checkDocket(auth, id, input.docketFileId) : null;

  const oldPath = await withTransaction(async (db) => {
    const order = await repo.lockOrder(db, auth, id);
    checkSent(order);
    // The app sends a delivery again when it could not tell if the first try arrived
    if (input.requestId && input.requestId === order.delivery_request_id) return null;
    if (input.requestId && input.replaces !== order.delivery_request_id) {
      throw conflict('DELIVERY_CHANGED', 'Someone else recorded this delivery meanwhile. Open the order and check what they wrote.');
    }
    const before = order.status === 'delivered' ? problemsOf(await repo.findItems(auth.tenantId, id, db)) : [];
    if (!(await repo.saveDelivery(db, auth, id, input))) throw errors.validation({ items: 'Record every item on this order once.' });

    const newDocket = input.docketFileId && input.docketFileId !== order.docket_file_id;
    if (newDocket) {
      await db.query(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [input.docketFileId, docketSize]);
      if (order.docket_file_id) await db.query('UPDATE files SET deleted_at = now() WHERE id = $1', [order.docket_file_id]);
    }

    const problems = problemsOf(await repo.findItems(auth.tenantId, id, db));
    const number = orderNumberText(order.order_number);
    await recordAudit(db, {
      tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'order', entityId: id,
      summary: `${order.status === 'delivered' ? 'Corrected' : 'Recorded'} the delivery of order ${number}`,
      before: { status: order.status, problems: before.join('; ') || null },
      after: { status: 'delivered', deliveredOn: input.deliveredOn, problems: problems.join('; ') || null },
    });
    if (problems.length && problems.join() !== before.join()) {
      await notify(db, {
        tenantId: auth.tenantId, userIds: await officeIds(db, auth.tenantId, 'orders'), exceptUserId: auth.userId, kind: 'delivery_problem',
        title: `Problem with the delivery of ${number}`, body: problems.join('. ').slice(0, 500), link: `/orders/${id}`,
      });
    }
    return newDocket ? order.docket_path : null;
  });
  if (oldPath) await removeFromStorage(oldPath);
  return get(auth, id);
}
