// /api/v1/suppliers: the owner and Office Admin manage them; a supervisor can look one up to order
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { supplierSchema } from './suppliers.schemas.js';
import * as service from './suppliers.service.js';

const router = Router();
router.use(authenticate, passwordGate);
const canRead = requireRole('owner', 'office_admin', 'supervisor');
const canEdit = requireRole('owner', 'office_admin');
const id = uuidParam('id', 'Supplier');

router.get('/', canRead, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = req.query.status === 'archived' ? 'archived' : 'active';
  // Without a limit it sends the whole list, which the order form needs to offer every choice
  res.json(await service.list(req.auth, { q, status, ...pageOf(req.query, 2000) }));
});

router.post('/', canEdit, validateBody(supplierSchema), async (req, res) => {
  res.status(201).json({ supplier: await service.create(req.auth, req.body) });
});

router.get('/:id', canRead, id, async (req, res) => res.json({ supplier: await service.get(req.auth, req.params.id) }));

router.put('/:id', canEdit, id, validateBody(supplierSchema), async (req, res) => {
  res.json({ supplier: await service.update(req.auth, req.params.id, req.body) });
});

router.post('/:id/archive', canEdit, id, async (req, res) => {
  res.json({ supplier: await service.setStatus(req.auth, req.params.id, 'archived') });
});

router.post('/:id/restore', canEdit, id, async (req, res) => {
  res.json({ supplier: await service.setStatus(req.auth, req.params.id, 'active') });
});

export default router;
