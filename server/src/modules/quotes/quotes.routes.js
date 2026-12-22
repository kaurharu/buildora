// /api/v1/quotes: the owner and Office Admin write quotes for clients.
// /api/v1/client-quotes: a client reads and answers their own.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { acceptSchema, declineSchema, quoteSchema } from './quotes.schemas.js';
import * as service from './quotes.service.js';
import * as clientSide from './clientQuotes.service.js';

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
router.post('/:id/send', id, async (req, res) => res.json({ quote: await service.send(req.auth, req.params.id) }));
router.post('/:id/take-back', id, async (req, res) => res.json({ quote: await service.takeBack(req.auth, req.params.id) }));
router.post('/:id/project', id, async (req, res) => res.json({ quote: await service.createProject(req.auth, req.params.id) }));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export const clientQuoteRoutes = Router();
clientQuoteRoutes.use(authenticate, passwordGate, requireRole('client'));
clientQuoteRoutes.get('/', async (req, res) => res.json(await clientSide.list(req.auth)));
clientQuoteRoutes.get('/:id', id, async (req, res) => res.json({ quote: await clientSide.get(req.auth, req.params.id) }));
clientQuoteRoutes.post('/:id/accept', id, validateBody(acceptSchema), async (req, res) => {
  res.json({ quote: await clientSide.decide(req.auth, req.params.id, { ...req.body, status: 'accepted' }) });
});
clientQuoteRoutes.post('/:id/decline', id, validateBody(declineSchema), async (req, res) => {
  res.json({ quote: await clientSide.decide(req.auth, req.params.id, { ...req.body, status: 'declined' }) });
});

export default router;
