// /api/v1/whs-records (I5): only for the office, because incident reports can hold health details
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { uuidParam } from '../../lib/ids.js';
import * as service from './whsRecords.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const projectId = uuidParam('projectId', 'Project');

router.get('/', async (req, res) => res.json(await service.list(req.auth)));
router.get('/:projectId', projectId, async (req, res) => res.json(await service.get(req.auth, req.params.projectId)));
router.get('/:projectId/pdf', projectId, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.projectId);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});

export default router;
