import { Router } from 'express';
import { query } from '../../db/pool.js';

const router = Router();

// GET /api/health: tells you the API is running and can reach the database.
router.get('/', async (req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', database: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'unreachable' });
  }
});

export default router;
