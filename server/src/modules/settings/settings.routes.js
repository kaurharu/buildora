// /api/v1/settings: the business's own choices. The Office Admin sees everything except what the business pays.
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { query, withTransaction } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';
import { recordAudit } from '../../lib/audit.js';
import { addForTrades } from '../costCodes/costCodes.service.js';
import { planView, PLAN_COLUMNS } from '../plans/plans.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));

async function get(auth) {
  const [{ rows: [t] }, { rows: trades }] = await Promise.all([
    query(
      `SELECT t.business_name, t.abn, t.suburb, rtrim(t.state) AS state, t.health_green_gap, t.health_yellow_gap, ${PLAN_COLUMNS}
         FROM tenants t LEFT JOIN plans pl ON pl.id = t.plan_id WHERE t.id = $1`, [auth.tenantId]),
    // A trade that Buildora no longer offers stays in the list while this business has it
    query(
      `SELECT c.id, c.name, tt.tenant_id IS NOT NULL AS chosen
         FROM trade_categories c LEFT JOIN tenant_trades tt ON tt.trade_category_id = c.id AND tt.tenant_id = $1
        WHERE c.status = 'active' OR tt.tenant_id IS NOT NULL ORDER BY c.sort_order, c.name`, [auth.tenantId]),
  ]);
  return {
    business: { businessName: t.business_name, abn: t.abn, suburb: t.suburb, state: t.state },
    trades,
    health: { greenGap: t.health_green_gap, yellowGap: t.health_yellow_gap },
    ...(auth.role === 'owner' && { plan: planView(t) }),
  };
}
const audit = (db, auth, summary, before, after) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, action: 'update', entityType: 'tenant', entityId: auth.tenantId, summary, before, after });

router.get('/', async (req, res) => res.json(await get(req.auth)));

const tradesSchema = z.object({ tradeIds: z.array(z.uuid()).min(1, 'Choose at least one trade').max(20, 'Choose up to 20 trades') });
router.put('/trades', validateBody(tradesSchema), async (req, res) => {
  const { tenantId } = req.auth;
  const ids = [...new Set(req.body.tradeIds)];
  await withTransaction(async (db) => {
    await db.query('SELECT 1 FROM tenants WHERE id = $1 FOR UPDATE', [tenantId]);
    const names = async () => (await db.query(
      `SELECT string_agg(c.name, ', ' ORDER BY c.name) AS names FROM tenant_trades tt JOIN trade_categories c ON c.id = tt.trade_category_id WHERE tt.tenant_id = $1`, [tenantId])).rows[0].names;
    const before = await names();
    const { rowCount } = await db.query(
      `SELECT 1 FROM trade_categories c WHERE c.id = ANY($2)
          AND (c.status = 'active' OR EXISTS (SELECT 1 FROM tenant_trades tt WHERE tt.tenant_id = $1 AND tt.trade_category_id = c.id))`, [tenantId, ids]);
    if (rowCount !== ids.length) throw errors.validation({ tradeIds: 'Choose trades from the list' });
    await db.query('DELETE FROM tenant_trades WHERE tenant_id = $1 AND trade_category_id <> ALL($2)', [tenantId, ids]);
    const { rows: added } = await db.query(
      `WITH added AS (INSERT INTO tenant_trades (tenant_id, trade_category_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING RETURNING trade_category_id)
       SELECT c.name FROM added a JOIN trade_categories c ON c.id = a.trade_category_id ORDER BY c.sort_order, c.name`, [tenantId, ids]);
    await addForTrades(db, req.auth, added.map((t) => t.name)); // a new trade brings its cost codes
    await audit(db, req.auth, 'Changed the trades of the business', { trades: before }, { trades: await names() });
  });
  res.json(await get(req.auth));
});

const gap = (max) => z.coerce.number('Enter a whole number').int('Enter a whole number').min(0, 'Use 0 or more').max(max, `Use ${max} or less`);
const healthSchema = z.object({ greenGap: gap(59), yellowGap: gap(60) })
  .refine((v) => v.yellowGap > v.greenGap, { path: ['yellowGap'], message: 'Use a higher number than for green' });
router.put('/health', validateBody(healthSchema), async (req, res) => {
  const { greenGap, yellowGap } = req.body;
  await withTransaction(async (db) => {
    const { rows: [before] } = await db.query(
      'SELECT health_green_gap AS "greenGap", health_yellow_gap AS "yellowGap" FROM tenants WHERE id = $1 FOR UPDATE', [req.auth.tenantId]);
    await db.query('UPDATE tenants SET health_green_gap = $2, health_yellow_gap = $3 WHERE id = $1', [req.auth.tenantId, greenGap, yellowGap]);
    await audit(db, req.auth, 'Changed when a project turns yellow and red', before, { greenGap, yellowGap });
  });
  res.json(await get(req.auth));
});

export default router;
