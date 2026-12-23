// /api/v1/assets: the machines, vehicles and tools of the business. The owner and Office Admin manage them.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { assetSchema, CATEGORIES } from './assets.schemas.js';
import * as service from './assets.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Asset');

router.get('/', async (req, res) => {
  res.json(await service.list(req.auth, {
    ...pageOf(req.query),
    q: typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '',
    status: req.query.status === 'archived' ? 'archived' : 'active',
    category: CATEGORIES.includes(req.query.category) ? req.query.category : null,
  }));
});

router.post('/', validateBody(assetSchema), async (req, res) => {
  res.status(201).json({ asset: await service.create(req.auth, req.body) });
});

router.get('/:id', id, async (req, res) => res.json({ asset: await service.get(req.auth, req.params.id) }));

router.put('/:id', id, validateBody(assetSchema), async (req, res) => {
  res.json({ asset: await service.update(req.auth, req.params.id, req.body) });
});

router.post('/:id/archive', id, async (req, res) => {
  res.json({ asset: await service.setStatus(req.auth, req.params.id, 'archived') });
});

router.post('/:id/restore', id, async (req, res) => {
  res.json({ asset: await service.setStatus(req.auth, req.params.id, 'active') });
});

export default router;
