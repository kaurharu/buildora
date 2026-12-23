// Plans of the platform: what a business pays Buildora, and until when it has paid.
// Nothing happens by itself when the time is over. The Platform Admin decides if a business is suspended.
import { query, withTransaction } from '../../db/pool.js';
import { businessRule, conflict, errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';

export const PLAN_COLUMNS = 'pl.id AS plan_id, pl.name AS plan_name, pl.description AS plan_description, pl.month_price AS plan_price, t.paid_until';
export function planView(r) {
  if (!r.plan_id) return null;
  const payment = !r.paid_until ? 'not_paid' : r.paid_until >= todayLocal() ? 'paid' : 'overdue';
  return { id: r.plan_id, name: r.plan_name, description: r.plan_description, monthPrice: r.plan_price, paidUntil: r.paid_until, payment };
}

const audit = (db, auth, entry) => recordAudit(db, { tenantId: null, actorUserId: auth.userId, ...entry });
const COLUMNS = 'id, name, description, month_price AS "monthPrice", status';

export async function list() {
  const { rows } = await query(
    `SELECT ${COLUMNS}, (SELECT count(*)::int FROM tenants t WHERE t.plan_id = p.id) AS "tenantCount" FROM plans p ORDER BY status, month_price, name`);
  return { items: rows };
}

const nameTaken = (err) => (err.code === '23505' ? conflict('PLAN_EXISTS', 'There is already a plan with this name.', { name: 'Choose another name' }) : err);

export async function create(auth, { name, description, monthPrice }) {
  try {
    await withTransaction(async (db) => {
      const { rows: [plan] } = await db.query(`INSERT INTO plans (name, description, month_price) VALUES ($1, $2, $3) RETURNING ${COLUMNS}`, [name, description, monthPrice]);
      await audit(db, auth, { action: 'create', entityType: 'plan', entityId: plan.id, summary: `Added the plan ${name}`, after: plan });
    });
  } catch (err) {
    throw nameTaken(err);
  }
  return list();
}

export async function update(auth, id, { name, description, monthPrice, status }) {
  try {
    await withTransaction(async (db) => {
      const { rows: [before] } = await db.query(`SELECT ${COLUMNS} FROM plans WHERE id = $1 FOR UPDATE`, [id]);
      if (!before) throw errors.notFound('Plan');
      const { rows: [after] } = await db.query(
        `UPDATE plans SET name = $2, description = $3, month_price = $4, status = $5 WHERE id = $1 RETURNING ${COLUMNS}`, [id, name, description, monthPrice, status]);
      await audit(db, auth, { action: 'update', entityType: 'plan', entityId: id, summary: `Changed the plan ${name}`, before, after });
    });
  } catch (err) {
    throw nameTaken(err);
  }
  return list();
}

export async function setForTenant(auth, tenantId, { planId, paidUntil }) {
  await withTransaction(async (db) => {
    const { rows: [t] } = await db.query('SELECT business_name, plan_id, paid_until FROM tenants WHERE id = $1 FOR UPDATE', [tenantId]);
    if (!t) throw errors.notFound('Contractor');
    const plan = async (id) => (id ? (await db.query('SELECT name, status FROM plans WHERE id = $1', [id])).rows[0] : null);
    const [before, after] = [await plan(t.plan_id), await plan(planId)];
    if (planId && !after) throw errors.validation({ planId: 'Choose a plan' });
    if (after?.status === 'archived' && planId !== t.plan_id) throw businessRule('PLAN_ARCHIVED', 'This plan is archived. Choose another one.');
    await db.query('UPDATE tenants SET plan_id = $2, paid_until = $3 WHERE id = $1', [tenantId, planId, planId ? paidUntil : null]);
    await audit(db, auth, { action: 'update', entityType: 'tenant', entityId: tenantId, summary: `Changed the plan of ${t.business_name}`,
      before: { plan: before?.name ?? null, paidUntil: t.paid_until }, after: { plan: after?.name ?? null, paidUntil: planId ? paidUntil : null } });
  });
}
