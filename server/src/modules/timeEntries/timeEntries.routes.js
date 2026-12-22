// /api/v1/time-entries: a worker's own clock. Both actions answer with the fresh page.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { clockInSchema, clockOutSchema } from './timeEntries.schemas.js';
import * as service from './timeEntries.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('employee'));

router.get('/mine', async (req, res) => res.json(await service.mine(req.auth)));
router.post('/clock-in', validateBody(clockInSchema), async (req, res) => res.status(201).json(await service.clockIn(req.auth, req.body)));
router.post('/clock-out', validateBody(clockOutSchema), async (req, res) => res.json(await service.clockOut(req.auth, req.body)));

export default router;
