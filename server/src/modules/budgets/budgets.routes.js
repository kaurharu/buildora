// /api/v1/projects/:id/budget: the owner and Office Admin only. Supervisors, workers and clients never see it.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { budgetSchema } from './budgets.schemas.js';
import * as service from './budgets.service.js';

const router = Router();
const guard = [authenticate, passwordGate, requireRole('owner', 'office_admin'), uuidParam('id', 'Project')];

router.get('/:id/budget', guard, async (req, res) => res.json(await service.get(req.auth, req.params.id)));
router.put('/:id/budget', guard, validateBody(budgetSchema), async (req, res) => {
  res.json(await service.save(req.auth, req.params.id, req.body));
});

export default router;
