// /api/v1/progress-claims (H4): for the offices of the two businesses of a job
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { claimSchema } from './progressClaims.schemas.js';
import * as service from './progressClaims.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Claim');

router.get('/defaults', async (req, res) => res.json(await service.defaults(req.auth)));
router.get('/job/:id', uuidParam('id', 'Job'), async (req, res) => res.json(await service.forJob(req.auth, req.params.id)));
router.post('/', validateBody(claimSchema), async (req, res) => res.status(201).json({ claim: await service.submit(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ claim: await service.get(req.auth, req.params.id) }));
router.post('/:id/withdraw', id, async (req, res) => res.json({ claim: await service.withdraw(req.auth, req.params.id) }));

export default router;
