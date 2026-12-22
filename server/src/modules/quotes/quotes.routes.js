// /api/v1/quotes: the owner and Office Admin write quotes for clients
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { quoteSchema } from './quotes.schemas.js';
import * as service from './quotes.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Quote');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { q, status, ...pageOf(req.query) }));
});
router.get('/defaults', async (req, res) => res.json(await service.defaults(req.auth)));
router.post('/', validateBody(quoteSchema), async (req, res) => res.status(201).json({ quote: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ quote: await service.get(req.auth, req.params.id) }));
router.put('/:id', id, validateBody(quoteSchema), async (req, res) => res.json({ quote: await service.update(req.auth, req.params.id, req.body) }));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export default router;
