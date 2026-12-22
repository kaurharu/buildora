// /api/v1/employees: the owner manages records and pay rates; the Office Admin reads them for payroll.
// Every change answers with the fresh employee.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { rateSchema, recordSchema } from './employees.schemas.js';
import * as service from './employees.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const canEdit = requireRole('owner');
const id = uuidParam('id', 'Employee');
const rateId = uuidParam('rateId', 'Pay rate');

router.get('/', async (req, res) => res.json(await service.list(req.auth)));
router.get('/:id', id, async (req, res) => res.json(await service.get(req.auth, req.params.id)));
router.put('/:id', canEdit, id, validateBody(recordSchema), async (req, res) => res.json(await service.saveRecord(req.auth, req.params.id, req.body)));
router.post('/:id/rates', canEdit, id, validateBody(rateSchema), async (req, res) => res.status(201).json(await service.saveRate(req.auth, req.params.id, req.body)));
router.delete('/:id/rates/:rateId', canEdit, id, rateId, async (req, res) => res.json(await service.removeRate(req.auth, req.params.id, req.params.rateId)));

export default router;
