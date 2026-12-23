// My profile rules (FR-USR-08 to 11, CR-03). Every signed-in user changes only their own details.
import { randomUUID } from 'node:crypto';
import { query, withTransaction } from '../../db/pool.js';
import { AppError, errors, businessRule } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { storage, storagePath, extensionFor } from '../../lib/storage.js';
import { todayLocal, daysBetween } from '../../lib/dates.js';

const forbidden = (message) => new AppError(403, 'FORBIDDEN', message);
const audit = (auth, entry, db = null) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, ...entry });
export const EXPIRING_DAYS = 30;
const MAX_CONTACTS = 5;

// ---------- Business tab (FR-USR-09) ----------

// Owners edit the business itself; ABN workers keep their own business details on their membership
async function businessOwnerKind(auth) {
  if (auth.role === 'owner') return 'tenant';
  if (auth.role === 'employee') {
    const { rows } = await query(`SELECT employee_type FROM memberships WHERE tenant_id = $1 AND user_id = $2`, [auth.tenantId, auth.userId]);
    if (rows[0]?.employee_type === 'abn') return 'membership';
  }
  throw forbidden('The Business tab is for contractor owners and ABN workers.');
}

const businessView = (r) => ({
  businessName: r.business_name,
  abn: r.abn ? r.abn.trim() : null,
  acn: r.acn ? r.acn.trim() : null,
  businessAddress: r.business_address,
  gstRegistered: r.gst_registered,
  // Only for a contractor: shown in the contractor directory (CT-06)
  ...('suburb' in r && { suburb: r.suburb, state: r.state }),
});

async function readBusiness(auth, kind) {
  const { rows } = kind === 'tenant'
    ? await query(`SELECT business_name, abn, acn, business_address, gst_registered, suburb, state FROM tenants WHERE id = $1`, [auth.tenantId])
    : await query(
      `SELECT business_name, abn, acn, business_address, gst_registered FROM memberships WHERE tenant_id = $1 AND user_id = $2`,
      [auth.tenantId, auth.userId],
    );
  return businessView(rows[0]);
}

export async function getBusiness(auth) {
  const kind = await businessOwnerKind(auth);
  return { business: await readBusiness(auth, kind), appliesTo: kind === 'tenant' ? 'business' : 'me' };
}

export async function updateBusiness(auth, input) {
  const kind = await businessOwnerKind(auth);
  const before = await readBusiness(auth, kind);
  const values = [input.businessName, input.abn, input.acn, input.businessAddress, input.gstRegistered];
  await withTransaction(async (db) => {
    if (kind === 'tenant') {
      await db.query(
        `UPDATE tenants SET business_name = $2, abn = $3, acn = $4, business_address = $5, gst_registered = $6, suburb = $7, state = $8 WHERE id = $1`,
        [auth.tenantId, ...values, input.suburb, input.state],
      );
    } else {
      await db.query(
        `UPDATE memberships SET business_name = $3, abn = $4, acn = $5, business_address = $6, gst_registered = $7
          WHERE tenant_id = $1 AND user_id = $2`,
        [auth.tenantId, auth.userId, ...values],
      );
    }
    await audit(auth, {
      action: 'update', entityType: kind === 'tenant' ? 'tenant' : 'user', entityId: kind === 'tenant' ? auth.tenantId : auth.userId,
      summary: kind === 'tenant' ? 'Changed the business details' : 'Changed their ABN business details',
      before, after: { businessName: input.businessName, abn: input.abn, acn: input.acn, businessAddress: input.businessAddress, gstRegistered: input.gstRegistered,
        ...(kind === 'tenant' && { suburb: input.suburb, state: input.state }) },
    }, db);
  });
  return getBusiness(auth);
}

// ---------- Licences and credentials (FR-USR-10) ----------

// valid, expiring (within 30 days), expired, or no_expiry
export function expiryStatus(expiresOn, today = todayLocal()) {
  if (!expiresOn) return 'no_expiry';
  const days = daysBetween(today, expiresOn);
  if (days < 0) return 'expired';
  if (days <= EXPIRING_DAYS) return 'expiring';
  return 'valid';
}

export async function licenceView(r, today = todayLocal()) {
  return {
    id: r.id,
    type: r.type,
    number: r.number,
    expiresOn: r.expires_on,
    status: expiryStatus(r.expires_on, today),
    daysLeft: r.expires_on ? daysBetween(today, r.expires_on) : null,
    forBusiness: Boolean(r.tenant_id),
    file: r.file_id && r.file_status === 'ready'
      ? { id: r.file_id, name: r.file_name, url: await storage.signedUrl(r.storage_path) }
      : null,
  };
}

const LICENCE_SELECT = `
  SELECT l.id, l.user_id, l.tenant_id, l.type, l.number, l.expires_on, l.file_id,
         f.original_name AS file_name, f.storage_path, f.status AS file_status
    FROM user_licences l LEFT JOIN files f ON f.id = l.file_id AND f.deleted_at IS NULL`;

// Personal credentials, plus the ones this user keeps for this business
export async function listLicences(auth) {
  const { rows } = await query(
    `${LICENCE_SELECT} WHERE l.user_id = $1 AND (l.tenant_id IS NULL OR l.tenant_id = $2)
      ORDER BY l.expires_on NULLS LAST, l.type`,
    [auth.userId, auth.tenantId],
  );
  const today = todayLocal();
  return { items: await Promise.all(rows.map((r) => licenceView(r, today))) };
}

async function loadOwnLicence(auth, id) {
  const { rows } = await query(`${LICENCE_SELECT} WHERE l.id = $1 AND l.user_id = $2`, [id, auth.userId]);
  if (!rows[0]) throw errors.notFound('Licence');
  return rows[0];
}

export async function addLicence(auth, input) {
  // Only an owner or ABN worker holds credentials for the business (for example public liability insurance)
  const forBusiness = input.forBusiness && (auth.role === 'owner' || (await businessOwnerKind(auth).catch(() => null)));
  const id = await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO user_licences (user_id, tenant_id, type, number, expires_on) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [auth.userId, forBusiness ? auth.tenantId : null, input.type, input.number, input.expiresOn ?? null],
    );
    await audit(auth, { action: 'create', entityType: 'licence', entityId: rows[0].id, summary: `Added ${input.type}`,
      after: { type: input.type, number: input.number, expiresOn: input.expiresOn ?? null } }, db);
    return rows[0].id;
  });
  return { licence: await licenceView(await loadOwnLicence(auth, id)) };
}

export async function updateLicence(auth, id, input) {
  const before = await loadOwnLicence(auth, id);
  await withTransaction(async (db) => {
    await db.query(`UPDATE user_licences SET type = $2, number = $3, expires_on = $4 WHERE id = $1`,
      [id, input.type, input.number, input.expiresOn ?? null]);
    await audit(auth, { action: 'update', entityType: 'licence', entityId: id, summary: `Changed ${input.type}`,
      before: { type: before.type, number: before.number, expiresOn: before.expires_on },
      after: { type: input.type, number: input.number, expiresOn: input.expiresOn ?? null } }, db);
  });
  return { licence: await licenceView(await loadOwnLicence(auth, id)) };
}

export async function deleteLicence(auth, id) {
  const l = await loadOwnLicence(auth, id);
  await withTransaction(async (db) => {
    await db.query(`DELETE FROM user_licences WHERE id = $1`, [id]);
    if (l.file_id) await db.query(`UPDATE files SET deleted_at = now() WHERE id = $1`, [l.file_id]);
    await audit(auth, { action: 'delete', entityType: 'licence', entityId: id, summary: `Deleted ${l.type}`,
      before: { type: l.type, number: l.number, expiresOn: l.expires_on } }, db);
  });
  if (l.storage_path) await storage.remove(l.storage_path);
}

// A photo or PDF of the licence: same three-call upload as project files (System Design 8.2)
export async function startLicenceFile(auth, id, input) {
  await loadOwnLicence(auth, id);
  const ext = extensionFor(input.fileName, input.mimeType);
  if (!ext) throw errors.validation({ fileName: 'The file name does not match its type' });
  const fileId = randomUUID();
  const path = storagePath({ tenantId: auth.tenantId, entityType: 'licence', entityId: id, fileId, ext });
  await query(
    `INSERT INTO files (id, tenant_id, entity_type, entity_id, kind, category, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, $2, 'licence', $3, 'document', 'Licence', $4, $5, $6, $7, $8)`,
    [fileId, auth.tenantId, id, path, input.fileName, input.mimeType, input.sizeBytes, auth.userId],
  );
  const upload = await storage.createUploadUrl(path);
  return { fileId, upload: { url: upload.url, token: upload.token, contentType: input.mimeType } };
}

export async function confirmLicenceFile(auth, id, fileId) {
  const l = await loadOwnLicence(auth, id);
  const { rows } = await query(
    `SELECT id, storage_path, size_bytes FROM files WHERE id = $1 AND entity_type = 'licence' AND entity_id = $2 AND uploaded_by = $3 AND deleted_at IS NULL`,
    [fileId, id, auth.userId],
  );
  if (!rows[0]) throw errors.notFound('File');
  const stored = await storage.info(rows[0].storage_path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The file has not arrived yet. Please try the upload again.');
  await withTransaction(async (db) => {
    await db.query(`UPDATE files SET status = 'ready', size_bytes = $2 WHERE id = $1`, [fileId, stored.size || rows[0].size_bytes]);
    // A new file replaces the old one
    if (l.file_id && l.file_id !== fileId) await db.query(`UPDATE files SET deleted_at = now() WHERE id = $1`, [l.file_id]);
    await db.query(`UPDATE user_licences SET file_id = $2 WHERE id = $1`, [id, fileId]);
    await audit(auth, { action: 'update', entityType: 'licence', entityId: id, summary: `Attached a file to ${l.type}` }, db);
  });
  if (l.storage_path && l.file_id !== fileId) await storage.remove(l.storage_path);
  return { licence: await licenceView(await loadOwnLicence(auth, id)) };
}

// ---------- Emergency contacts (FR-USR-11) ----------

const contactView = (r) => ({ id: r.id, name: r.name, relationship: r.relationship, phone: r.phone });

export async function listContacts(userId) {
  const { rows } = await query(`SELECT id, name, relationship, phone FROM emergency_contacts WHERE user_id = $1 ORDER BY created_at`, [userId]);
  return { items: rows.map(contactView) };
}

export async function addContact(auth, input) {
  const { rows: [{ n }] } = await query(`SELECT count(*)::int AS n FROM emergency_contacts WHERE user_id = $1`, [auth.userId]);
  if (n >= MAX_CONTACTS) throw businessRule('TOO_MANY_CONTACTS', `You can keep up to ${MAX_CONTACTS} emergency contacts.`);
  await withTransaction(async (db) => {
    const { rows } = await db.query(
      `INSERT INTO emergency_contacts (user_id, name, relationship, phone) VALUES ($1, $2, $3, $4) RETURNING id`,
      [auth.userId, input.name, input.relationship, input.phone],
    );
    await audit(auth, { action: 'create', entityType: 'emergency_contact', entityId: rows[0].id, summary: `Added emergency contact ${input.name}` }, db);
  });
  return listContacts(auth.userId);
}

export async function updateContact(auth, id, input) {
  const { rowCount } = await query(
    `UPDATE emergency_contacts SET name = $3, relationship = $4, phone = $5 WHERE id = $1 AND user_id = $2`,
    [id, auth.userId, input.name, input.relationship, input.phone],
  );
  if (!rowCount) throw errors.notFound('Contact');
  await audit(auth, { action: 'update', entityType: 'emergency_contact', entityId: id, summary: `Changed emergency contact ${input.name}` });
  return listContacts(auth.userId);
}

export async function deleteContact(auth, id) {
  const { rows } = await query(`DELETE FROM emergency_contacts WHERE id = $1 AND user_id = $2 RETURNING name`, [id, auth.userId]);
  if (!rows[0]) throw errors.notFound('Contact');
  await audit(auth, { action: 'delete', entityType: 'emergency_contact', entityId: id, summary: `Deleted emergency contact ${rows[0].name}` });
  return listContacts(auth.userId);
}

// CR-03: the employer (owner, Office Admin) and a supervisor see their staff's emergency contacts
export async function contactsOfStaff(auth, userId) {
  if (!['owner', 'office_admin', 'supervisor'].includes(auth.role)) throw forbidden('Not available for your role');
  const { rowCount } = await query(
    `SELECT 1 FROM memberships WHERE tenant_id = $1 AND user_id = $2 AND role IN ('owner', 'office_admin', 'supervisor', 'employee')`,
    [auth.tenantId, userId],
  );
  if (!rowCount) throw errors.notFound('User');
  return listContacts(userId);
}
