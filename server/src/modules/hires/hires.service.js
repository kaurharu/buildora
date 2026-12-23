// Hired equipment (G4): ask a company for a price, book it, and see the cost on the project day by day
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { dayText, todayLocal } from '../../lib/dates.js';
import { AppError, businessRule, conflict, errors } from '../../lib/errors.js';
import { MailProviderError } from '../../lib/mail/providers.js';
import { buildEmail, sendEmail } from '../../lib/mail/send.js';
import { notify, officeIds } from '../../lib/notify.js';
import * as mail from '../mail/mail.service.js';
import { findSender } from '../orders/orders.repository.js';
import { hireCost } from './hireCost.js';

const audit = (db, auth, entry) => recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'hire', ...entry });
const GROUPS = { open: ['draft', 'requested', 'quoted', 'booked'], done: ['returned', 'cancelled'] };

const SELECT = `
  SELECT h.id, h.machine, h.project_id AS "projectId", p.name AS "projectName", p.status AS "projectStatus", h.supplier_id AS "supplierId", s.business_name AS "supplierName",
         s.contact_name AS "contactName", s.email AS "supplierEmail", s.phone AS "supplierPhone", h.cost_code_id AS "costCodeId", c.code || ' ' || c.name AS "costCode",
         h.first_day AS "firstDay", h.last_day AS "lastDay", h.notes, h.status, h.day_rate AS "dayRate", h.delivery_fee AS "deliveryFee",
         h.asked_at AS "askedAt", h.asked_email AS "askedEmail", h.returned_on AS "returnedOn", h.rating, h.rating_note AS "ratingNote",
         k.days, k.total, k.spent
    FROM hires h
    JOIN projects p ON p.id = h.project_id JOIN suppliers s ON s.id = h.supplier_id LEFT JOIN cost_codes c ON c.id = h.cost_code_id
    CROSS JOIN LATERAL (${hireCost}) k
   WHERE h.tenant_id = $1`;

const view = (h) => ({ ...h, spent: ['booked', 'returned'].includes(h.status) ? h.spent : '0.00', overdue: h.status === 'booked' && h.lastDay < todayLocal() });

export async function list(auth, group) {
  const { rows } = await query(`${SELECT} AND h.status = ANY($2) ORDER BY ${group === 'done' ? 'h.updated_at DESC' : 'h.first_day'}, h.id LIMIT 200`,
    [auth.tenantId, Object.hasOwn(GROUPS, group) ? GROUPS[group] : GROUPS.open]);
  return { items: rows.map(view) };
}

async function find(db, auth, id, lock = '') {
  const { rows: [h] } = await db.query(`${SELECT} AND h.id = $2 ${lock}`, [auth.tenantId, id]);
  if (!h) throw errors.notFound('Hire');
  return h;
}
export const get = async (auth, id) => view(await find({ query }, auth, id));

// The companies this business may choose from, with how their earlier hires went (4.11)
export async function choices(auth) {
  const [{ rows: companies }, { rows: projects }, { rows: costCodes }] = await Promise.all([
    query(
      `SELECT s.id, s.business_name AS name, count(h.id)::int AS hires, round(avg(h.rating), 1)::float8 AS rating
         FROM suppliers s LEFT JOIN hires h ON h.tenant_id = s.tenant_id AND h.supplier_id = s.id AND h.status = 'returned'
        WHERE s.tenant_id = $1 AND s.status = 'active' GROUP BY s.id ORDER BY count(h.id) DESC, lower(s.business_name), s.id`, [auth.tenantId]),
    query(`SELECT id, name FROM projects WHERE tenant_id = $1 AND status IN ('planned', 'in_progress') ORDER BY name, id`, [auth.tenantId]),
    query(`SELECT id, code || ' ' || name AS name FROM cost_codes WHERE tenant_id = $1 AND status = 'active' ORDER BY code`, [auth.tenantId]),
  ]);
  return { companies, projects, costCodes };
}

async function checkCostCode(db, auth, costCodeId) {
  if (!costCodeId) return;
  const { rowCount } = await db.query(`SELECT 1 FROM cost_codes WHERE tenant_id = $1 AND id = $2 AND status = 'active'`, [auth.tenantId, costCodeId]);
  if (!rowCount) throw errors.validation({ costCodeId: 'Choose a cost code from your list' });
}
async function checkChoices(db, auth, input) {
  const { rowCount: supplier } = await db.query(`SELECT 1 FROM suppliers WHERE tenant_id = $1 AND id = $2 AND status = 'active'`, [auth.tenantId, input.supplierId]);
  if (!supplier) throw errors.validation({ supplierId: 'Choose a company from your suppliers' });
  const { rowCount: project } = await db.query(`SELECT 1 FROM projects WHERE tenant_id = $1 AND id = $2 AND status IN ('planned', 'in_progress')`, [auth.tenantId, input.projectId]);
  if (!project) throw errors.validation({ projectId: 'Choose a project that is still open' });
  await checkCostCode(db, auth, input.costCodeId);
}
const values = (i) => [i.machine, i.supplierId, i.projectId, i.costCodeId, i.firstDay, i.lastDay, i.notes];

export async function create(auth, input) {
  const id = await withTransaction(async (db) => {
    await checkChoices(db, auth, input);
    const { rows: [h] } = await db.query(
      `INSERT INTO hires (tenant_id, created_by, machine, supplier_id, project_id, cost_code_id, first_day, last_day, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`, [auth.tenantId, auth.userId, ...values(input)]);
    await audit(db, auth, { action: 'create', entityId: h.id, summary: `Planned to hire ${input.machine}`, after: input });
    return h.id;
  });
  return get(auth, id);
}

const TEXT = { draft: 'is not sent yet', requested: 'waits for a price', quoted: 'has a price', booked: 'is booked', returned: 'is returned', cancelled: 'is cancelled' };
// Runs one change on a locked hire that is in one of these statuses
async function change(auth, id, statuses, work) {
  await withTransaction(async (db) => {
    const h = await find(db, auth, id, 'FOR UPDATE OF h');
    if (!statuses.includes(h.status)) throw conflict('HIRE_CHANGED', `This hire ${TEXT[h.status]}. Refresh the page.`);
    await work(db, h);
  });
  return get(auth, id);
}

export const update = (auth, id, input) => change(auth, id, ['draft'], async (db, h) => {
  await checkChoices(db, auth, input);
  await db.query('UPDATE hires SET machine = $2, supplier_id = $3, project_id = $4, cost_code_id = $5, first_day = $6, last_day = $7, notes = $8 WHERE id = $1', [id, ...values(input)]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the hire of ${input.machine}`,
    before: { machine: h.machine, supplierId: h.supplierId, projectId: h.projectId, costCodeId: h.costCodeId, firstDay: h.firstDay, lastDay: h.lastDay, notes: h.notes }, after: input });
});

export async function getEmail(auth, id) {
  const [h, sender, { connection }] = await Promise.all([get(auth, id), findSender(auth), mail.get(auth)]);
  return {
    hire: { machine: h.machine, status: h.status }, connection,
    email: {
      to: h.supplierEmail,
      subject: `Hire request: ${h.machine}`.slice(0, 200),
      body: [
        `Hi ${h.contactName || h.supplierName},`,
        `We would like to hire: ${h.machine}.`,
        `From: ${dayText(h.firstDay)}\nUntil: ${dayText(h.lastDay)}\nFor: ${h.projectName}`,
        h.notes,
        'Is it available? Please reply with your price per day and your price for delivery and pick-up, both without GST.',
        ['Kind regards,', sender.full_name, sender.business_name, sender.phone].filter(Boolean).join('\n'),
      ].filter(Boolean).join('\n\n'),
    },
  };
}

// Asked by phone, or with an email from somewhere else
export const markAsked = (auth, id) => change(auth, id, ['draft'], async (db, h) => {
  await db.query(`UPDATE hires SET status = 'requested', asked_at = now() WHERE id = $1`, [id]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Asked ${h.supplierName} for a price for ${h.machine}` });
});

// The status changes first, so pressing Send twice sends one email. It goes back if the email surely was not sent.
export async function sendRequest(auth, id, email) {
  await change(auth, id, ['draft'], (db) => db.query(`UPDATE hires SET status = 'requested', asked_at = now(), asked_email = $2 WHERE id = $1`, [id, email.to]));
  let mailbox;
  try {
    mailbox = await mail.openMailbox(auth);
    const sender = await findSender(auth);
    await sendEmail(mailbox.provider, mailbox.accessToken, await buildEmail({ from: { name: sender.full_name, address: mailbox.email }, to: email.to, subject: email.subject, text: email.body }));
  } catch (err) {
    if (!err.unsure) await query(`UPDATE hires SET status = 'draft', asked_at = NULL, asked_email = NULL WHERE tenant_id = $1 AND id = $2 AND status = 'requested'`, [auth.tenantId, id]);
    if (!(err instanceof MailProviderError)) throw err;
    console.error('Hire request failed:', err.message);
    const name = mail.PROVIDER_NAMES[mailbox.provider];
    throw new AppError(502, 'MAIL_NOT_SENT', err.unsure
      ? `${name} did not answer. Look in your Sent folder to see if the email left.`
      : `${name} did not accept the email, so it was not sent. Please try again.`);
  }
  const h = await get(auth, id);
  await audit(null, auth, { action: 'update', entityId: id, summary: `Asked ${h.supplierName} for a price for ${h.machine}`, after: { to: email.to } });
  return h;
}

export const setQuote = (auth, id, { dayRate, deliveryFee }) => change(auth, id, ['draft', 'requested', 'quoted'], async (db, h) => {
  await db.query(`UPDATE hires SET status = 'quoted', day_rate = $2, delivery_fee = $3 WHERE id = $1`, [id, dayRate, deliveryFee]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Entered the price of ${h.supplierName} for ${h.machine}`,
    before: { dayRate: h.dayRate, deliveryFee: h.deliveryFee }, after: { dayRate, deliveryFee } });
});

// From here on it counts as committed money. seen is the price on the screen, so nobody books a price they have not read.
export const book = (auth, id, seen) => change(auth, id, ['quoted'], async (db, h) => {
  if (h.projectStatus === 'closed') throw businessRule('PROJECT_CLOSED', 'This project is closed and read-only.');
  if (Number(seen.dayRate) !== Number(h.dayRate) || Number(seen.deliveryFee) !== Number(h.deliveryFee)) throw conflict('HIRE_CHANGED', 'The price has changed. Refresh the page and look at it again.');
  if (h.lastDay < todayLocal()) throw businessRule('HIRE_PAST', 'These days are over. Cancel this hire and make a new one.');
  await db.query(`UPDATE hires SET status = 'booked' WHERE id = $1`, [id]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Booked ${h.machine} from ${h.supplierName}`, after: { total: h.total } });
});

export const giveBack = (auth, id, { returnedOn, rating, ratingNote }) => change(auth, id, ['booked'], async (db, h) => {
  if (returnedOn < h.firstDay) throw errors.validation({ returnedOn: 'This is before the first day' });
  await db.query(`UPDATE hires SET status = 'returned', returned_on = $2, rating = $3, rating_note = $4 WHERE id = $1`, [id, returnedOn, rating, ratingNote]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Returned ${h.machine} to ${h.supplierName}`, after: { returnedOn, rating, ratingNote } });
});

export const cancel = (auth, id) => change(auth, id, ['draft', 'requested', 'quoted', 'booked'], async (db, h) => {
  if (h.status === 'booked' && h.firstDay <= todayLocal()) throw businessRule('HIRE_STARTED', 'This hire has started. Mark it as returned instead.');
  await db.query(`UPDATE hires SET status = 'cancelled' WHERE id = $1`, [id]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Cancelled the hire of ${h.machine}`, before: { status: h.status }, after: { status: 'cancelled' } });
});

// Only a label for the business's own budget, so it can change at any step
export const setCostCode = (auth, id, { costCodeId }) => change(auth, id, Object.keys(TEXT), async (db, h) => {
  await checkCostCode(db, auth, costCodeId);
  await db.query('UPDATE hires SET cost_code_id = $2 WHERE id = $1', [id, costCodeId]);
  await audit(db, auth, { action: 'update', entityId: id, summary: `Changed the cost code of the hire of ${h.machine}` });
});

// On the last day: it has to go back, or it costs another day. The UPDATE claims it, so nobody hears it twice.
export async function remindBack({ today, tenantId = null }) {
  return withTransaction(async (db) => {
    const { rows } = await db.query(
      `UPDATE hires h SET told_back_for = h.last_day FROM suppliers s, tenants t
        WHERE s.id = h.supplier_id AND t.id = h.tenant_id AND t.status = 'active' AND h.status = 'booked' AND h.last_day <= $1
          AND h.told_back_for IS DISTINCT FROM h.last_day AND ($2::uuid IS NULL OR h.tenant_id = $2)
        RETURNING h.id, h.tenant_id, h.machine, h.last_day, s.business_name`, [today, tenantId]);
    for (const h of rows) {
      await notify(db, { tenantId: h.tenant_id, userIds: await officeIds(db, h.tenant_id, 'hires'), kind: 'equipment', title: `${h.machine} has to go back`,
        body: `The last day at ${h.business_name} is ${dayText(h.last_day)}. Every day after that costs more.`, link: `/hires/${h.id}` });
    }
    return rows.length;
  });
}
