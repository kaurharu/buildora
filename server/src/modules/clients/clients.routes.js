// /api/v1/clients (Builder Owner and Office Admin)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { createClientSchema, updateClientSchema } from './clients.schemas.js';
import * as service from './clients.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Client');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  res.json(await service.list(req.auth, { q }));
});

router.post('/', validateBody(createClientSchema), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.body));
});

router.get('/:id', id, async (req, res) => res.json({ client: await service.get(req.auth, req.params.id) }));

router.patch('/:id', id, validateBody(updateClientSchema), async (req, res) => {
  res.json({ client: await service.update(req.auth, req.params.id, req.body) });
});

router.post('/:id/reset-password', id, async (req, res) => res.json(await service.reset(req.auth, req.params.id)));

export default router;
