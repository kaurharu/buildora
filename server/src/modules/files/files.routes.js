// /api/v1/projects/{id}/files and /api/v1/files/{id}
import { Router } from 'express';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { startUploadSchema, updateFileSchema } from './files.schemas.js';
import * as service from './files.service.js';

const signedIn = [authenticate, passwordGate];
const UUID = /^[0-9a-f-]{36}$/i;

// Mounted on /projects next to the project routes, so sign-in is checked per route here
export const projectFileRoutes = Router();
const pid = uuidParam('id', 'Project');

projectFileRoutes.get('/:id/files', ...signedIn, pid, async (req, res) => {
  const kind = ['photo', 'document'].includes(req.query.kind) ? req.query.kind : undefined;
  const stageId = UUID.test(req.query.stageId || '') ? req.query.stageId : undefined;
  res.json(await service.listForProject(req.auth, req.params.id, { kind, stageId }));
});
projectFileRoutes.post('/:id/files', ...signedIn, pid, validateBody(startUploadSchema), async (req, res) => {
  res.status(201).json(await service.startUpload(req.auth, req.params.id, req.body));
});

export const fileRoutes = Router();
fileRoutes.use(...signedIn);
const fid = uuidParam('id', 'File');

fileRoutes.post('/:id/confirm', fid, async (req, res) => res.json(await service.confirmUpload(req.auth, req.params.id)));
fileRoutes.patch('/:id', fid, validateBody(updateFileSchema), async (req, res) => {
  res.json(await service.update(req.auth, req.params.id, req.body));
});
fileRoutes.delete('/:id', fid, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
