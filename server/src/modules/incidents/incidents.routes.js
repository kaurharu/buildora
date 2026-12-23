// /api/v1/incidents (I3)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { actionSchema, doneSchema, incidentSchema, newIncidentSchema, regulatorSchema, witnessSchema } from './incidents.schemas.js';
import * as service from './incidents.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const office = requireRole('owner', 'office_admin');
const id = uuidParam('id', 'Incident');
const part = (name) => uuidParam('partId', name);
const send = (res, incident) => res.json({ incident });

router.get('/', async (req, res) => res.json(await service.list(req.auth, { status: req.query.status === 'closed' ? 'closed' : 'open', ...pageOf(req.query) })));
router.post('/', validateBody(newIncidentSchema), async (req, res) => res.status(201).json({ incident: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => send(res, await service.get(req.auth, req.params.id)));
router.put('/:id', id, validateBody(incidentSchema), async (req, res) => send(res, await service.update(req.auth, req.params.id, req.body)));
router.put('/:id/regulator', id, validateBody(regulatorSchema), async (req, res) => send(res, await service.setRegulator(req.auth, req.params.id, req.body)));
router.post('/:id/witnesses', id, validateBody(witnessSchema), async (req, res) => send(res, await service.addWitness(req.auth, req.params.id, req.body)));
router.delete('/:id/witnesses/:partId', id, part('Witness'), async (req, res) => send(res, await service.removeWitness(req.auth, req.params.id, req.params.partId)));
router.post('/:id/actions', id, validateBody(actionSchema), async (req, res) => send(res, await service.addAction(req.auth, req.params.id, req.body)));
router.put('/:id/actions/:partId', id, part('Action'), validateBody(doneSchema), async (req, res) => send(res, await service.setActionDone(req.auth, req.params.id, req.params.partId, req.body.done)));
router.post('/:id/close', office, id, async (req, res) => send(res, await service.close(req.auth, req.params.id)));
router.post('/:id/reopen', office, id, async (req, res) => send(res, await service.reopen(req.auth, req.params.id)));
router.post('/:id/photos', id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.photos.start(req.auth, req.params.id, req.body)));
router.post('/:id/photos/:partId/confirm', id, part('File'), async (req, res) => send(res, await service.photos.confirm(req.auth, req.params.id, req.params.partId)));
router.delete('/:id/photos/:partId', id, part('File'), async (req, res) => send(res, await service.photos.remove(req.auth, req.params.id, req.params.partId)));

export default router;
