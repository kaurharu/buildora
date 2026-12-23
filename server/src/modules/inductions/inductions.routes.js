// /api/v1/inductions (I4). :projectId, because a project has one induction.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { inductionSchema, signSchema } from './inductions.schemas.js';
import * as service from './inductions.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee'));
const projectId = uuidParam('projectId', 'Project');

router.get('/', async (req, res) => res.json(await service.list(req.auth)));
router.get('/records/:id', uuidParam('id', 'Induction'), async (req, res) => res.json({ record: await service.getRecord(req.auth, req.params.id) }));
router.get('/:projectId', projectId, async (req, res) => res.json(await service.get(req.auth, req.params.projectId)));
router.put('/:projectId', requireRole('owner', 'office_admin'), projectId, validateBody(inductionSchema), async (req, res) => res.json(await service.save(req.auth, req.params.projectId, req.body)));
router.post('/:projectId/sign', requireRole('supervisor', 'employee'), projectId, validateBody(signSchema), async (req, res) => res.json(await service.sign(req.auth, req.params.projectId, req.body)));

export default router;
