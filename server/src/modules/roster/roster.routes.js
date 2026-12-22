// /api/v1/roster: my own shifts, and the office's plan of a week
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { readWeek, weekStart } from '../../lib/dates.js';
import { uuidParam } from '../../lib/ids.js';
import { copySchema, shiftSchema } from './roster.schemas.js';
import * as service from './roster.service.js';

const router = Router();
router.use(authenticate, passwordGate);
router.get('/mine', requireRole('employee', 'supervisor'), async (req, res) => res.json(await service.mine(req.auth)));

router.use(requireRole('owner', 'office_admin'));
router.get('/', async (req, res) => res.json(await service.list(req.auth, readWeek(req.query.week))));
router.post('/', validateBody(shiftSchema), async (req, res) => res.status(201).json(await service.add(req.auth, req.body)));
router.post('/copy', validateBody(copySchema), async (req, res) => res.status(201).json(await service.copyWeekBefore(req.auth, weekStart(req.body.week))));
router.delete('/:id', uuidParam('id', 'Shift'), async (req, res) => res.json(await service.remove(req.auth, req.params.id)));

export default router;
