// /api/v1/equipment (G2): check machines out and in
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { conditionSchema, startSchema } from './equipment.schemas.js';
import * as service from './equipment.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const id = uuidParam('id', 'Check-out');
const fileId = uuidParam('fileId', 'File');
const send = (res, checkout) => res.json({ checkout });

router.get('/', async (req, res) => res.json(await service.list(req.auth)));
router.post('/', validateBody(startSchema), async (req, res) => res.status(201).json({ checkout: await service.start(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => send(res, await service.get(req.auth, req.params.id)));
router.post('/:id/out', id, validateBody(conditionSchema), async (req, res) => send(res, await service.checkOut(req.auth, req.params.id, req.body)));
router.post('/:id/in', id, validateBody(conditionSchema), async (req, res) => send(res, await service.checkIn(req.auth, req.params.id, req.body)));
router.delete('/:id', id, async (req, res) => {
  await service.cancel(req.auth, req.params.id);
  res.status(204).end();
});

for (const [folder, photos] of [['out-photos', service.outPhotos], ['in-photos', service.inPhotos]]) {
  router.post(`/:id/${folder}`, id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await photos.start(req.auth, req.params.id, req.body)));
  router.post(`/:id/${folder}/:fileId/confirm`, id, fileId, async (req, res) => send(res, await photos.confirm(req.auth, req.params.id, req.params.fileId)));
  router.delete(`/:id/${folder}/:fileId`, id, fileId, async (req, res) => send(res, await photos.remove(req.auth, req.params.id, req.params.fileId)));
}

export default router;
