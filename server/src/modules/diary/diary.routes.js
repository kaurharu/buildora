// /api/v1/diary (1.24): the office, and supervisors for their own projects
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { entrySchema, newEntrySchema } from './diary.schemas.js';
import * as service from './diary.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const id = uuidParam('id', 'Diary entry');
const fileId = uuidParam('fileId', 'File');
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

router.get('/', async (req, res) => {
  const { project, q } = req.query;
  res.json(await service.list(req.auth, { projectId: UUID.test(project) ? project : null, q: typeof q === 'string' ? q.trim().slice(0, 100) : '', ...pageOf(req.query) }));
});
router.post('/', validateBody(newEntrySchema), async (req, res) => res.status(201).json({ entry: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ entry: await service.get(req.auth, req.params.id) }));
router.put('/:id', id, validateBody(entrySchema), async (req, res) => res.json({ entry: await service.update(req.auth, req.params.id, req.body) }));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
router.post('/:id/photos', id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.photos.start(req.auth, req.params.id, req.body)));
router.post('/:id/photos/:fileId/confirm', id, fileId, async (req, res) => res.json({ entry: await service.photos.confirm(req.auth, req.params.id, req.params.fileId) }));
router.delete('/:id/photos/:fileId', id, fileId, async (req, res) => res.json({ entry: await service.photos.remove(req.auth, req.params.id, req.params.fileId) }));

export default router;
