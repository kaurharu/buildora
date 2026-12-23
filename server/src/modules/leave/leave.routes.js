// /api/v1/leave: my own leave, and the office's answers. Every change answers with the fresh page.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { balanceSchema, declineSchema, requestSchema } from './leave.schemas.js';
import * as service from './leave.service.js';

const router = Router();
router.use(authenticate, passwordGate);
const worker = requireRole('employee', 'supervisor');
const office = requireRole('owner', 'office_admin');
const anyone = requireRole('owner', 'office_admin', 'employee', 'supervisor');
const id = uuidParam('id', 'Leave request');
const userId = uuidParam('userId', 'Person');

router.get('/mine', worker, async (req, res) => res.json(await service.mine(req.auth)));
router.post('/', worker, validateBody(requestSchema), async (req, res) => res.status(201).json(await service.ask(req.auth, req.body)));
router.post('/:id/cancel', anyone, id, async (req, res) => res.json(await service.cancel(req.auth, req.params.id)));

router.get('/', office, async (req, res) => res.json(await service.list(req.auth)));
router.post('/:id/approve', office, id, async (req, res) => res.json(await service.approve(req.auth, req.params.id)));
router.post('/:id/decline', office, id, validateBody(declineSchema), async (req, res) => res.json(await service.decline(req.auth, req.params.id, req.body)));
router.get('/balances/:userId', office, userId, async (req, res) => res.json(await service.balanceOf(req.auth, req.params.userId)));
router.put('/balances/:userId', requireRole('owner'), userId, validateBody(balanceSchema), async (req, res) => {
  res.json(await service.setBalance(req.auth, req.params.userId, req.body));
});

export default router;
