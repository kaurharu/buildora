// /api/v1/reports: the owner and Office Admin only, like budgets
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import * as service from './reports.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));

router.get('/projects', async (req, res) => res.json(await service.projects(req.auth, { closed: req.query.closed === '1' })));

export default router;
