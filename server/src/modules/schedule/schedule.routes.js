// /api/v1/schedule (1.10): the office, and the supervisors of the project
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { stagePlanSchema } from './schedule.schemas.js';
import * as service from './schedule.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));

router.get('/projects/:id', uuidParam('id', 'Project'), async (req, res) => res.json(await service.get(req.auth, req.params.id)));
router.post('/projects/:id/first-plan', uuidParam('id', 'Project'), async (req, res) => res.json(await service.makeFirstPlan(req.auth, req.params.id)));
router.put('/stages/:id', uuidParam('id', 'Stage'), validateBody(stagePlanSchema), async (req, res) => res.json(await service.planStage(req.auth, req.params.id, req.body)));

export default router;
