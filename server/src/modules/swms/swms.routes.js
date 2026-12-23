// /api/v1/swms (I1)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { draftSchema, newSwmsSchema, projectsSchema, revisionSchema } from './swms.schemas.js';
import * as service from './swms.service.js';

const router = Router();
router.use(authenticate, passwordGate);
const office = requireRole('owner', 'office_admin');
const signer = requireRole('supervisor', 'employee');
const id = uuidParam('id', 'SWMS');
const revisionId = uuidParam('id', 'Revision');
const fileId = uuidParam('fileId', 'File');
const send = (res, swms) => res.json({ swms });

router.get('/', office, async (req, res) => res.json(await service.list(req.auth, { status: req.query.status === 'archived' ? 'archived' : 'active', ...pageOf(req.query) })));
router.get('/mine', signer, async (req, res) => res.json(await service.mine(req.auth)));
router.post('/', office, validateBody(newSwmsSchema), async (req, res) => res.status(201).json({ swms: await service.create(req.auth, req.body) }));

router.get('/revisions/:id', office, revisionId, async (req, res) => res.json({ revision: await service.getRevision(req.auth, req.params.id) }));
router.post('/revisions/:id/files', office, revisionId, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.files.start(req.auth, req.params.id, req.body)));
router.post('/revisions/:id/files/:fileId/confirm', office, revisionId, fileId, async (req, res) => send(res, await service.files.confirm(req.auth, req.params.id, req.params.fileId)));
router.delete('/revisions/:id/files/:fileId', office, revisionId, fileId, async (req, res) => send(res, await service.files.remove(req.auth, req.params.id, req.params.fileId)));

router.get('/:id', requireRole('owner', 'office_admin', 'supervisor', 'employee'), id, async (req, res) => send(res, await service.get(req.auth, req.params.id)));
router.put('/:id/draft', office, id, validateBody(draftSchema), async (req, res) => send(res, await service.saveDraft(req.auth, req.params.id, req.body)));
router.delete('/:id/draft', office, id, async (req, res) => send(res, await service.discardDraft(req.auth, req.params.id)));
router.post('/:id/publish', office, id, validateBody(revisionSchema), async (req, res) => send(res, await service.publish(req.auth, req.params.id, req.body.revisionId)));
router.put('/:id/projects', office, id, validateBody(projectsSchema), async (req, res) => send(res, await service.setProjects(req.auth, req.params.id, req.body.projectIds)));
router.post('/:id/archive', office, id, async (req, res) => send(res, await service.setStatus(req.auth, req.params.id, 'archived')));
router.post('/:id/restore', office, id, async (req, res) => send(res, await service.setStatus(req.auth, req.params.id, 'active')));
router.post('/:id/sign', signer, id, validateBody(revisionSchema), async (req, res) => send(res, await service.sign(req.auth, req.params.id, req.body.revisionId)));

export default router;
