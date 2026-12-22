// /api/v1/time-entries: a person's own clock, and a supervisor's crew. Every action answers with the fresh page.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { clockInSchema, clockOutSchema, crewInSchema, crewOutSchema } from './timeEntries.schemas.js';
import * as service from './timeEntries.service.js';
import * as crew from './crew.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('employee', 'supervisor'));
const supervisor = requireRole('supervisor');

router.get('/mine', async (req, res) => res.json(await service.mine(req.auth)));
router.post('/clock-in', validateBody(clockInSchema), async (req, res) => res.status(201).json(await service.clockIn(req.auth, req.body)));
router.post('/clock-out', validateBody(clockOutSchema), async (req, res) => res.json(await service.clockOut(req.auth, req.body)));

router.get('/crew', supervisor, async (req, res) => res.json(await crew.list(req.auth)));
router.post('/crew', supervisor, validateBody(crewInSchema), async (req, res) => res.status(201).json(await crew.clockIn(req.auth, req.body)));
router.post('/crew/:id/clock-out', supervisor, uuidParam('id', 'Entry'), validateBody(crewOutSchema), async (req, res) => {
  res.json(await crew.clockOut(req.auth, req.params.id, req.body));
});

export default router;
