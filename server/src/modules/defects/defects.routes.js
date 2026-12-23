// /api/v1/projects/:id/defects and /api/v1/defects (H7)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { defectSchema, noteSchema, reopenSchema } from './defects.schemas.js';
import * as service from './defects.service.js';

const guards = [authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor')];

export const projectDefectRoutes = Router();
const pid = uuidParam('id', 'Project');
projectDefectRoutes.get('/:id/defects', guards, pid, async (req, res) => res.json(await service.listForProject(req.auth, req.params.id, { group: req.query.group, ...pageOf(req.query) })));
projectDefectRoutes.post('/:id/defects', guards, pid, validateBody(defectSchema), async (req, res) => res.status(201).json({ defect: await service.create(req.auth, req.params.id, req.body) }));

export const defectRoutes = Router();
defectRoutes.use(guards);
const id = uuidParam('id', 'Defect');
const fileId = uuidParam('fileId', 'File');
defectRoutes.get('/job/:id', requireRole('owner', 'office_admin'), uuidParam('id', 'Job'), async (req, res) => res.json(await service.listForJob(req.auth, req.params.id)));
defectRoutes.get('/:id', id, async (req, res) => res.json({ defect: await service.get(req.auth, req.params.id) }));
defectRoutes.put('/:id', id, validateBody(defectSchema), async (req, res) => res.json({ defect: await service.update(req.auth, req.params.id, req.body) }));
defectRoutes.post('/:id/fixed', id, validateBody(noteSchema), async (req, res) => res.json({ defect: await service.markFixed(req.auth, req.params.id, req.body.note) }));
defectRoutes.post('/:id/close', id, validateBody(noteSchema), async (req, res) => res.json({ defect: await service.close(req.auth, req.params.id, req.body.note) }));
defectRoutes.post('/:id/reopen', id, validateBody(reopenSchema), async (req, res) => res.json({ defect: await service.reopen(req.auth, req.params.id, req.body.note) }));

// Photos of the problem (/photos) and of the repair (/fix-photos)
for (const [path, files] of [['photos', service.photos], ['fix-photos', service.fixPhotos]]) {
  defectRoutes.post(`/:id/${path}`, id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await files.start(req.auth, req.params.id, req.body)));
  defectRoutes.post(`/:id/${path}/:fileId/confirm`, id, fileId, async (req, res) => res.json({ defect: await files.confirm(req.auth, req.params.id, req.params.fileId) }));
  defectRoutes.delete(`/:id/${path}/:fileId`, id, fileId, async (req, res) => res.json({ defect: await files.remove(req.auth, req.params.id, req.params.fileId) }));
}
