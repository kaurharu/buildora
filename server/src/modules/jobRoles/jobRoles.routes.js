// GET /api/v1/job-roles: the list to choose from (Builder Owner and Office Admin)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { listJobRoles } from './jobRoles.js';

const router = Router();

router.get('/', authenticate, passwordGate, requireRole('owner', 'office_admin'), async (req, res) => res.json({ items: await listJobRoles() }));

export default router;
