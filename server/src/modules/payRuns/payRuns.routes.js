// /api/v1/pay-runs: the office pays people on payroll. Workers read their own at /payslips.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { claimsSchema, createSchema, extraSchema, finaliseSchema, reopenSchema, superSchema } from './payRuns.schemas.js';
import * as service from './payRuns.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Pay run');
const extraId = uuidParam('extraId', 'Extra');
const answer = (action, status = 200) => async (req, res) => res.status(status).json({ payRun: await action(req) });

router.get('/', async (req, res) => res.json(await service.list(req.auth, pageOf(req.query))));
router.post('/', validateBody(createSchema), answer((req) => service.create(req.auth, req.body), 201));
router.get('/:id', id, answer((req) => service.get(req.auth, req.params.id)));
router.get('/:id/csv', id, async (req, res) => {
  const { fileName, file } = await service.csv(req.auth, req.params.id);
  res.type('text/csv').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
router.put('/:id/claims', id, validateBody(claimsSchema), answer((req) => service.setClaims(req.auth, req.params.id, req.body)));
router.post('/:id/extras', id, validateBody(extraSchema), answer((req) => service.addExtra(req.auth, req.params.id, req.body), 201));
router.delete('/:id/extras/:extraId', id, extraId, answer((req) => service.removeExtra(req.auth, req.params.id, req.params.extraId)));
router.post('/:id/finalise', id, validateBody(finaliseSchema), answer((req) => service.finalise(req.auth, req.params.id, req.body)));
router.put('/:id/super', id, validateBody(superSchema), answer((req) => service.setSuper(req.auth, req.params.id, req.body)));
router.post('/:id/reopen', id, validateBody(reopenSchema), answer((req) => service.reopen(req.auth, req.params.id, req.body)));

export default router;
