// /api/v1/orders: the owner and Office Admin for every project, a supervisor for assigned projects
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { orderSchema } from './orders.schemas.js';
import * as service from './orders.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const id = uuidParam('id', 'Order');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { q, status }));
});
router.post('/', validateBody(orderSchema), async (req, res) => {
  res.status(201).json({ order: await service.create(req.auth, req.body) });
});
router.get('/:id', id, async (req, res) => res.json({ order: await service.get(req.auth, req.params.id) }));
router.get('/:id/pdf', id, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.id);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});
router.put('/:id', id, validateBody(orderSchema), async (req, res) => {
  res.json({ order: await service.update(req.auth, req.params.id, req.body) });
});
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export default router;
