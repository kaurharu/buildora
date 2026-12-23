// Enquiries between contractors (5.16). Both businesses see the same conversation, each through its own tenant id.
// Neither learns the other's email, phone or the name of the person who wrote: they share that themselves if they want to.
import { env } from '../../config/env.js';
import { query, withTransaction } from '../../db/pool.js';
import { AppError, businessRule, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { notify, officeIds } from '../../lib/notify.js';
import { nextPage } from '../../lib/paging.js';
import { isInDirectory } from '../subcontractors/subcontractors.repository.js';

// Against spam: enough for real work, too few for advertising
const PER_DAY = 10;
const PAUSE_DAYS = 30; // after the other business closed the last enquiry

const SELECT = `
  SELECT e.id, e.subject, e.place, e.needed_from AS "neededFrom", e.created_at AS "createdAt",
         e.from_tenant_id = $1 AS sent, e.closed_at IS NOT NULL AS closed, e.closed_by_tenant_id = $1 AS "closedByUs",
         o.id AS "otherId", o.business_name AS "otherName", o.status = 'active' AS "otherActive", l.body AS "lastBody", l.created_at AS "lastAt", l.tenant_id = $1 AS "lastFromUs",
         (SELECT count(*)::int FROM enquiry_messages m WHERE m.enquiry_id = e.id AND m.tenant_id <> $1
             AND m.id > CASE WHEN e.from_tenant_id = $1 THEN e.from_read_id ELSE e.to_read_id END) AS unread
    FROM enquiries e
    JOIN tenants o ON o.id = CASE WHEN e.from_tenant_id = $1 THEN e.to_tenant_id ELSE e.from_tenant_id END
    JOIN LATERAL (SELECT * FROM enquiry_messages m WHERE m.enquiry_id = e.id ORDER BY m.id DESC LIMIT 1) l ON true`;

export async function list(auth, { sent, limit, offset }) {
  const { rows } = await query(`${SELECT} WHERE ${sent ? 'e.from_tenant_id' : 'e.to_tenant_id'} = $1 ORDER BY e.closed_at IS NOT NULL, l.id DESC LIMIT $2 OFFSET $3`,
    [auth.tenantId, limit + 1, offset]);
  const { rows: items, hasMore } = nextPage(rows, limit);
  return { items, hasMore };
}

// Only the two businesses can find it. For everyone else it does not exist.
async function find(db, auth, id, { lock = false } = {}) {
  if (lock) await db.query('SELECT 1 FROM enquiries WHERE id = $2 AND $1 IN (from_tenant_id, to_tenant_id) FOR UPDATE', [auth.tenantId, id]);
  const { rows: [enquiry] } = await db.query(`${SELECT} WHERE e.id = $2 AND $1 IN (e.from_tenant_id, e.to_tenant_id)`, [auth.tenantId, id]);
  if (!enquiry) throw errors.notFound('Enquiry');
  return enquiry;
}

export async function get(auth, id) {
  const enquiry = await find({ query }, auth, id);
  const { rows: messages } = await query(
    `SELECT m.id, m.tenant_id = $1 AS mine, CASE WHEN m.tenant_id = $1 THEN u.full_name END AS "authorName", m.body, m.created_at AS at
       FROM enquiry_messages m LEFT JOIN users u ON u.id = m.author_id WHERE m.enquiry_id = $2 ORDER BY m.id DESC LIMIT 200`, [auth.tenantId, id]);
  messages.reverse();
  const read = enquiry.sent ? 'from_read_id' : 'to_read_id';
  await query(`UPDATE enquiries SET ${read} = greatest(${read}, $2) WHERE id = $1`, [id, messages.at(-1)?.id ?? 0]);
  await query(`UPDATE notifications SET read_at = now() WHERE tenant_id = $1 AND user_id = $2 AND kind = 'enquiry' AND link = $3 AND read_at IS NULL`, [auth.tenantId, auth.userId, `/enquiries/${id}`]);
  const { rows: [mine] } = await query('SELECT status FROM tenant_subcontractors WHERE main_tenant_id = $1 AND sub_tenant_id = $2', [auth.tenantId, enquiry.otherId]);
  return { enquiry: { ...enquiry, unread: 0, listStatus: mine?.status ?? null }, messages };
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'enquiry', ...entry });

async function addMessage(db, auth, enquiryId, otherId, body, title) {
  await db.query('INSERT INTO enquiry_messages (enquiry_id, tenant_id, author_id, body) VALUES ($1, $2, $3, $4)', [enquiryId, auth.tenantId, auth.userId, body]);
  const link = `/enquiries/${enquiryId}`;
  const userIds = await officeIds(db, otherId, 'enquiries');
  // Several quick messages are one notification
  await db.query(`DELETE FROM notifications WHERE tenant_id = $1 AND user_id = ANY($2) AND kind = 'enquiry' AND link = $3 AND read_at IS NULL`, [otherId, userIds, link]);
  await notify(db, { tenantId: otherId, userIds, kind: 'enquiry', title, body: body.length > 120 ? `${body.slice(0, 117)}…` : body, link });
}

const ownName = async (db, auth) => (await db.query('SELECT business_name FROM tenants WHERE id = $1', [auth.tenantId])).rows[0].business_name;

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    // One at a time per business, so two quick clicks cannot both pass the limit
    await db.query('SELECT 1 FROM tenants WHERE id = $1 FOR UPDATE', [auth.tenantId]);
    if (!(await isInDirectory(db, auth.tenantId, input.contractorId))) throw errors.notFound('Contractor');
    const { rows: [past] } = await db.query(
      `SELECT (SELECT id FROM enquiries WHERE from_tenant_id = $1 AND to_tenant_id = $2 AND closed_at IS NULL) AS open_id,
              (SELECT count(*)::int FROM enquiries WHERE from_tenant_id = $1 AND created_at > now() - interval '24 hours') AS today,
              (SELECT to_char((max(closed_at) + make_interval(days => $3)) AT TIME ZONE $4, 'DD/MM/YYYY') FROM enquiries
                WHERE from_tenant_id = $1 AND to_tenant_id = $2 AND closed_by_tenant_id = $2 AND closed_at > now() - make_interval(days => $3)) AS again_on`,
      [auth.tenantId, input.contractorId, PAUSE_DAYS, env.timeZone]);
    if (past.open_id) throw businessRule('ENQUIRY_OPEN', 'You already have an open enquiry with this business. Write your message there.');
    if (past.again_on) throw businessRule('ENQUIRY_PAUSED', `This business closed your last enquiry. You can write to them again on ${past.again_on}.`);
    if (past.today >= PER_DAY) throw new AppError(429, 'TOO_MANY_ENQUIRIES', `You can send ${PER_DAY} new enquiries in 24 hours. Please try again tomorrow.`);
    const { rows: [e] } = await db.query(
      'INSERT INTO enquiries (from_tenant_id, to_tenant_id, subject, place, needed_from, created_by) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
      [auth.tenantId, input.contractorId, input.subject, input.place, input.neededFrom, auth.userId]);
    await addMessage(db, auth, e.id, input.contractorId, input.message, `Enquiry from ${await ownName(db, auth)}: ${input.subject}`);
    const { otherName } = await find(db, auth, e.id);
    await audit(db, auth, { action: 'create', entityId: e.id, summary: `Sent an enquiry to ${otherName}`, after: { subject: input.subject } });
    return e.id;
  });
  return get(auth, id);
}

export async function reply(auth, id, body) {
  await withTransaction(async (db) => {
    const e = await find(db, auth, id, { lock: true });
    if (e.closed) throw businessRule('ENQUIRY_CLOSED', 'This enquiry is closed.');
    if (!e.otherActive) throw businessRule('CONTRACTOR_INACTIVE', `${e.otherName} is not active on Buildora now, so they would not see this.`);
    await addMessage(db, auth, id, e.otherId, body, `${await ownName(db, auth)} wrote about ${e.subject}`);
  });
  return get(auth, id);
}

// Either side can close it, for example when the job is given to someone else. Closing twice changes nothing.
export async function close(auth, id) {
  await withTransaction(async (db) => {
    const e = await find(db, auth, id, { lock: true });
    if (e.closed) return;
    await db.query('UPDATE enquiries SET closed_at = now(), closed_by_tenant_id = $2 WHERE id = $1', [id, auth.tenantId]);
    await notify(db, { tenantId: e.otherId, userIds: await officeIds(db, e.otherId, 'enquiries'), kind: 'enquiry', title: `${await ownName(db, auth)} closed the enquiry: ${e.subject}`, link: `/enquiries/${id}` });
    await audit(db, auth, { action: 'update', entityId: id, summary: `Closed the enquiry with ${e.otherName}`, before: { closed: false }, after: { closed: true } });
  });
  return get(auth, id);
}
