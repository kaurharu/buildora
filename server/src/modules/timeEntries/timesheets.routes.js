// /api/v1/timesheets: my own week, and the office's view of everyone. ?week= is any day of the week.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { readWeek } from '../../lib/dates.js';
import { uuidParam } from '../../lib/ids.js';
import { approveSchema, removeSchema, undoSchema, visitSchema } from './timesheets.schemas.js';
import * as service from './timesheets.service.js';

const router = Router();
router.use(authenticate, passwordGate);
router.get('/mine', requireRole('employee', 'supervisor'), async (req, res) => res.json(await service.mine(req.auth, readWeek(req.query.week))));

router.use(requireRole('owner', 'office_admin'));
const person = uuidParam('userId', 'Person');
const entry = uuidParam('entryId', 'Entry');

router.get('/', async (req, res) => res.json(await service.list(req.auth, readWeek(req.query.week))));
router.get('/:userId', person, async (req, res) => res.json(await service.get(req.auth, req.params.userId, readWeek(req.query.week))));
router.post('/:userId/approve', person, validateBody(approveSchema), async (req, res) => res.json(await service.approve(req.auth, req.params.userId, req.body)));
router.post('/:userId/undo-approval', person, validateBody(undoSchema), async (req, res) => res.json(await service.undoApproval(req.auth, req.params.userId, req.body)));
router.post('/:userId/entries', person, validateBody(visitSchema), async (req, res) => res.status(201).json(await service.add(req.auth, req.params.userId, req.body)));
router.put('/:userId/entries/:entryId', person, entry, validateBody(visitSchema), async (req, res) => {
  res.json(await service.change(req.auth, req.params.userId, req.params.entryId, req.body));
});
// POST, not DELETE, because removing needs a reason in the body
router.post('/:userId/entries/:entryId/remove', person, entry, validateBody(removeSchema), async (req, res) => {
  res.json(await service.remove(req.auth, req.params.userId, req.params.entryId, req.body));
});

export default router;
