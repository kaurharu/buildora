// /api/v1/calendar (K6): it shows pay days and invoices, so only for the owner and Office Admin
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { eventSchema } from './calendar.schemas.js';
import * as service from './calendar.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Event');

router.get('/', async (req, res) => res.json(await service.month(req.auth, req.query.month)));
router.post('/events', validateBody(eventSchema), async (req, res) => res.status(201).json({ event: await service.create(req.auth, req.body) }));
router.get('/events/:id', id, async (req, res) => res.json({ event: await service.get(req.auth, req.params.id) }));
router.put('/events/:id', id, validateBody(eventSchema), async (req, res) => res.json({ event: await service.update(req.auth, req.params.id, req.body) }));
router.delete('/events/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export default router;
