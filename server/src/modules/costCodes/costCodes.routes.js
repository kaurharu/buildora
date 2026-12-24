// /api/v1/cost-codes: the owner and Office Admin manage them; a supervisor can read them to raise an order.
// Every change answers with the fresh list.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { builtInSchema, costCodeSchema } from './costCodes.schemas.js';
import * as service from './costCodes.service.js';

const router = Router();
router.use(authenticate, passwordGate);
const canRead = requireRole('owner', 'office_admin', 'supervisor');
const canEdit = requireRole('owner', 'office_admin');
const id = uuidParam('id', 'Cost code');

router.get('/', canRead, async (req, res) => res.json(await service.list(req.auth)));
router.post('/', canEdit, validateBody(costCodeSchema), async (req, res) => res.status(201).json(await service.create(req.auth, req.body)));
router.get('/built-in', canEdit, async (req, res) => res.json(await service.builtIn(req.auth)));
router.post('/built-in', canEdit, validateBody(builtInSchema), async (req, res) => res.status(201).json(await service.addTrade(req.auth, req.body.trade)));
router.post('/starter', canEdit, async (req, res) => res.status(201).json(await service.addStarter(req.auth)));
router.put('/:id', canEdit, id, validateBody(costCodeSchema), async (req, res) => res.json(await service.update(req.auth, req.params.id, req.body)));
router.post('/:id/archive', canEdit, id, async (req, res) => res.json(await service.setStatus(req.auth, req.params.id, 'archived')));
router.post('/:id/restore', canEdit, id, async (req, res) => res.json(await service.setStatus(req.auth, req.params.id, 'active')));

export default router;
