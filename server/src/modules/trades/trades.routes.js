// GET /api/v1/trade-categories: active trades for selection lists (any signed-in user)
import { Router } from 'express';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { query } from '../../db/pool.js';

const router = Router();

router.get('/', authenticate, passwordGate, async (req, res) => {
  const { rows } = await query(
    `SELECT id, name FROM trade_categories WHERE status = 'active' ORDER BY sort_order, name`,
  );
  res.json({ items: rows });
});

export default router;
