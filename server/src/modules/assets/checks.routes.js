// /api/v1/asset-checks (G3): services and papers of assets. Adding one is under /assets/{id}/checks.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { checkSchema, doneSchema } from './checks.schemas.js';
import * as service from './checks.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Service or paper');
const fileId = uuidParam('fileId', 'File');
const send = (res, check) => res.json({ check });

router.get('/', async (req, res) => res.json(await service.list(req.auth)));
router.get('/:id', id, async (req, res) => send(res, await service.get(req.auth, req.params.id)));
router.put('/:id', id, validateBody(checkSchema), async (req, res) => send(res, await service.update(req.auth, req.params.id, req.body)));
router.post('/:id/done', id, validateBody(doneSchema), async (req, res) => send(res, await service.done(req.auth, req.params.id, req.body)));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
router.post('/:id/files', id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.files.start(req.auth, req.params.id, req.body)));
router.post('/:id/files/:fileId/confirm', id, fileId, async (req, res) => send(res, await service.files.confirm(req.auth, req.params.id, req.params.fileId)));
router.delete('/:id/files/:fileId', id, fileId, async (req, res) => send(res, await service.files.remove(req.auth, req.params.id, req.params.fileId)));

export default router;
