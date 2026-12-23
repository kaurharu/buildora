// The compliance gate (H1): a subcontractor needs valid insurance and licences before it gets or starts work.
// Nothing about being "OK" is saved: it is worked out from the expiry dates each time, so it changes by itself at midnight.
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { daysBetween, todayLocal } from '../../lib/dates.js';
import { notify, officeIds } from '../../lib/notify.js';
import { storage } from '../../lib/storage.js';
import { expiryStatus } from '../profile/profile.service.js';

// types: the names used in My profile > Licences. Insurance always ends, so without an expiry date it proves nothing.
export const REQUIREMENTS = {
  public_liability: { label: 'Public liability insurance', types: ['Public liability insurance'], mustExpire: true },
  licence: { label: 'Trade or builder licence', types: ['Trade licence', 'Builder licence'], mustExpire: false },
  workers_comp: { label: 'Workers compensation insurance', types: ['Workers compensation insurance'], mustExpire: true },
  swms: { label: 'SWMS', types: ['SWMS'], mustExpire: true }, // from their own SWMS library (I1), not from My profile
};
const ALL_TYPES = Object.values(REQUIREMENTS).flatMap((r) => r.types);
const GOOD = ['valid', 'expiring', 'no_expiry'];
export const longDay = (date) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Renewed insurance is often a second document: the one that lasts longest counts
const lastsLonger = (a, b) => (a.expires_on || '9999') > (b.expires_on || '9999');

function checkOne(key, licences, today) {
  const { label, types, mustExpire } = REQUIREMENTS[key];
  const usable = licences.filter((l) => types.includes(l.type) && (l.expires_on || !mustExpire));
  const best = usable.reduce((top, l) => (!top || lastsLonger(l, top) ? l : top), null);
  if (!best) return { key, label, state: licences.some((l) => types.includes(l.type)) ? 'no_date' : 'missing', doc: null };
  return { key, label, state: expiryStatus(best.expires_on, today), doc: best };
}

// How several subcontractors stand with one main contractor: a Map from the subcontractor's id
export async function complianceFor(mainId, subIds, db = { query }, today = todayLocal()) {
  const { rows: links } = await db.query(
    `SELECT ts.sub_tenant_id, ts.docs_asked_at, ts.docs_shared_at, m.sub_requirements
       FROM tenant_subcontractors ts JOIN tenants m ON m.id = ts.main_tenant_id
      WHERE ts.main_tenant_id = $1 AND ts.sub_tenant_id = ANY($2::uuid[])`,
    [mainId, subIds],
  );
  // Only the owner's documents: an ABN worker keeps their own insurance under the same employer
  const { rows: licences } = await db.query(
    `SELECT m.tenant_id AS sub_id, l.id, l.type, l.number, l.expires_on, f.original_name AS file_name, f.storage_path
       FROM user_licences l
       JOIN memberships m ON m.user_id = l.user_id AND m.role = 'owner' AND m.status = 'active' AND (l.tenant_id IS NULL OR l.tenant_id = m.tenant_id)
       LEFT JOIN files f ON f.id = l.file_id AND f.deleted_at IS NULL AND f.status = 'ready'
      WHERE m.tenant_id = ANY($1::uuid[]) AND l.type = ANY($2)`,
    [subIds, ALL_TYPES],
  );
  // The review date of a SWMS counts as its expiry date
  const { rows: swms } = await db.query(
    `SELECT s.tenant_id AS sub_id, s.id AS swms_id, 'SWMS' AS type, r.title || ', revision ' || r.number AS number, r.review_on AS expires_on
       FROM swms s JOIN swms_revisions r ON r.swms_id = s.id AND r.status = 'current' WHERE s.tenant_id = ANY($1::uuid[]) AND s.status = 'active'`, [subIds]);
  const documents = [...licences, ...swms];
  return new Map(links.map((link) => {
    const own = documents.filter((l) => l.sub_id === link.sub_tenant_id);
    const items = Object.keys(REQUIREMENTS).filter((key) => link.sub_requirements.includes(key)).map((key) => checkOne(key, own, today));
    const good = items.every((i) => GOOD.includes(i.state));
    const shared = Boolean(link.docs_shared_at);
    // Nothing required: nothing to share either
    return [link.sub_tenant_id, { items, good, shared, askedAt: link.docs_asked_at, ok: items.length === 0 || (shared && good) }];
  }));
}

export async function complianceOf(mainId, subId, db) {
  return (await complianceFor(mainId, [subId], db)).get(subId);
}

const PROBLEM = {
  missing: (i) => `${i.label} is missing`,
  no_date: (i) => `${i.label} has no expiry date`,
  expired: (i) => `${i.label} expired on ${longDay(i.doc.expires_on)}`,
};
export const problemsOf = (c) => c.items.filter((i) => PROBLEM[i.state]).map((i) => PROBLEM[i.state](i));

const docView = async (i, today) => ({
  key: i.key,
  label: i.label,
  state: i.state,
  ...(i.doc && {
    type: i.doc.type, number: i.doc.number, expiresOn: i.doc.expires_on, daysLeft: i.doc.expires_on ? daysBetween(today, i.doc.expires_on) : null,
    swmsId: i.doc.swms_id,
    file: i.doc.storage_path ? { name: i.doc.file_name, url: await storage.signedUrl(i.doc.storage_path) } : null,
  }),
});

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'subcontractor', ...entry });
const nameOf = async (db, tenantId) => (await db.query('SELECT business_name FROM tenants WHERE id = $1', [tenantId])).rows[0].business_name;

// ---- What we ask of every subcontractor ----
export async function getRequirements(auth) {
  const { rows } = await query('SELECT sub_requirements FROM tenants WHERE id = $1', [auth.tenantId]);
  return { items: Object.entries(REQUIREMENTS).map(([key, r]) => ({ key, label: r.label, required: rows[0].sub_requirements.includes(key) })) };
}

export async function saveRequirements(auth, required) {
  await withTransaction(async (db) => {
    const { rows } = await db.query('SELECT sub_requirements FROM tenants WHERE id = $1 FOR UPDATE', [auth.tenantId]);
    await db.query('UPDATE tenants SET sub_requirements = $2 WHERE id = $1', [auth.tenantId, required]);
    await audit(db, auth, { entityId: auth.tenantId, summary: 'Changed the documents subcontractors need', before: { required: rows[0].sub_requirements }, after: { required } });
  });
  return getRequirements(auth);
}

// ---- The main contractor's side: the documents of one subcontractor, once shared ----
export async function forMain(auth, subId) {
  const c = await complianceOf(auth.tenantId, subId);
  if (!c) throw errors.notFound('Subcontractor');
  const today = todayLocal();
  return {
    documents: {
      shared: c.shared, askedAt: c.askedAt, ok: c.ok,
      // Before sharing, not even "missing" or "expired" is told
      items: c.shared ? await Promise.all(c.items.map((i) => docView(i, today))) : c.items.map(({ key, label }) => ({ key, label, state: null })),
    },
  };
}

export async function ask(auth, subId) {
  await withTransaction(async (db) => {
    const { rows: [link] } = await db.query(
      `SELECT ts.status, ts.docs_asked_at > now() - interval '1 day' AS asked_today, t.business_name FROM tenant_subcontractors ts JOIN tenants t ON t.id = ts.sub_tenant_id
        WHERE ts.main_tenant_id = $1 AND ts.sub_tenant_id = $2 FOR UPDATE OF ts`,
      [auth.tenantId, subId],
    );
    if (!link) throw errors.notFound('Subcontractor');
    if (link.status !== 'active') throw businessRule('SUBCONTRACTOR_EXPIRED', `You expired ${link.business_name}. Un-expire them first.`);
    if (link.asked_today) throw businessRule('ASKED_TODAY', `You already asked ${link.business_name} today. Give them a day to answer.`);
    const { items } = await complianceOf(auth.tenantId, subId, db);
    if (!items.length) throw businessRule('NOTHING_REQUIRED', 'You do not ask for any documents. Choose them under Required documents first.');
    await db.query('UPDATE tenant_subcontractors SET docs_asked_at = now() WHERE main_tenant_id = $1 AND sub_tenant_id = $2', [auth.tenantId, subId]);
    await audit(db, auth, { entityId: subId, summary: `Asked ${link.business_name} for documents`, after: { documents: items.map((i) => i.label) } });
    await notify(db, {
      tenantId: subId, userIds: await officeIds(db, subId, 'jobs-for-others', 'compliance'), kind: 'compliance', title: `${await nameOf(db, auth.tenantId)} asks for your documents`,
      body: items.map((i) => i.label).join(', '), link: `/document-requests/${auth.tenantId}`,
    });
  });
  return forMain(auth, subId);
}

// ---- The subcontractor's side: who asks for our documents, and sharing them ----
const REQUESTS = `
  SELECT ts.main_tenant_id, m.business_name FROM tenant_subcontractors ts JOIN tenants m ON m.id = ts.main_tenant_id
   WHERE ts.sub_tenant_id = $1 AND ts.status = 'active' AND (ts.docs_asked_at IS NOT NULL OR ts.docs_shared_at IS NOT NULL)`;

export async function listRequests(auth) {
  const { rows } = await query(`${REQUESTS} ORDER BY ts.docs_shared_at IS NOT NULL, lower(m.business_name) LIMIT 200`, [auth.tenantId]);
  return {
    items: await Promise.all(rows.map(async (r) => {
      const c = await complianceOf(r.main_tenant_id, auth.tenantId);
      return { id: r.main_tenant_id, businessName: r.business_name, shared: c.shared, good: c.good };
    })),
  };
}

export async function getRequest(auth, mainId) {
  const { rows: [r] } = await query(`${REQUESTS} AND ts.main_tenant_id = $2`, [auth.tenantId, mainId]);
  if (!r) throw errors.notFound('Request');
  const c = await complianceOf(mainId, auth.tenantId);
  const today = todayLocal();
  return { request: { id: mainId, businessName: r.business_name, shared: c.shared, good: c.good, items: await Promise.all(c.items.map((i) => docView(i, today))) } };
}

export async function setShared(auth, mainId, shared) {
  const { request } = await getRequest(auth, mainId);
  await withTransaction(async (db) => {
    const { rowCount } = await db.query(
      `UPDATE tenant_subcontractors SET docs_shared_at = CASE WHEN $3 THEN now() END, docs_shared_by = CASE WHEN $3 THEN $4::uuid END
        WHERE main_tenant_id = $1 AND sub_tenant_id = $2 AND (docs_shared_at IS NOT NULL) <> $3`,
      [mainId, auth.tenantId, shared, auth.userId],
    );
    if (!rowCount) return; // a double tap changes nothing
    await audit(db, auth, { entityId: mainId, summary: `${shared ? 'Shared our documents' : 'Stopped sharing our documents'} with ${request.businessName}` });
    await notify(db, {
      tenantId: mainId, userIds: await officeIds(db, mainId, 'subcontractors'), kind: 'compliance', link: `/subcontractors/${auth.tenantId}`,
      title: `${await nameOf(db, auth.tenantId)} ${shared ? 'shared its documents with you' : 'stopped sharing its documents'}`,
    });
  });
  return getRequest(auth, mainId);
}
