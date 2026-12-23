// GET /api/v1/addresses?q=: suggestions while somebody types an address
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { searchAddresses } from './addressSearch.js';

const router = Router();
router.use(authenticate, passwordGate);

// The search is a free public service, so one person cannot send it a flood
const limit = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: 'draft-8', legacyHeaders: false, keyGenerator: (req) => req.auth.userId,
  handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many searches. Please wait a minute or type the address.' } }),
});

router.get('/', limit, async (req, res) => res.json({ items: await searchAddresses(typeof req.query.q === 'string' ? req.query.q : '') }));

export default router;
