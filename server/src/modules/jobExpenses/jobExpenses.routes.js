// /api/v1/job-expenses (H8): for the offices of the two businesses of a job
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { jobExpenseSchema, receiptSchema } from '../expenses/expenses.schemas.js';
import { MOVE_SCHEMAS } from '../payments/moves.js';
import * as service from './jobExpenses.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Expense');
const jobId = uuidParam('id', 'Job');
const fileId = uuidParam('fileId', 'File');

router.get('/', async (req, res) => {
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { status, ...pageOf(req.query) }));
});
router.get('/defaults', async (req, res) => res.json(await service.defaults(req.auth)));
router.get('/job/:id', jobId, async (req, res) => res.json(await service.forJob(req.auth, req.params.id)));
router.post('/job/:id', jobId, validateBody(jobExpenseSchema), async (req, res) => res.status(201).json({ expense: await service.create(req.auth, req.params.id, req.body) }));

router.get('/:id', id, async (req, res) => res.json({ expense: await service.get(req.auth, req.params.id) }));
router.put('/:id', id, validateBody(jobExpenseSchema), async (req, res) => res.json({ expense: await service.update(req.auth, req.params.id, req.body) }));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
router.post('/:id/send', id, async (req, res) => res.json({ expense: await service.send(req.auth, req.params.id) }));
router.post('/:id/take-back', id, async (req, res) => res.json({ expense: await service.takeBack(req.auth, req.params.id) }));
router.post('/:id/receipts', id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.receipts.start(req.auth, req.params.id, req.body)));
router.post('/:id/receipts/:fileId/confirm', id, fileId, async (req, res) => res.json({ expense: await service.receipts.confirm(req.auth, req.params.id, req.params.fileId) }));
router.delete('/:id/receipts/:fileId', id, fileId, async (req, res) => res.json({ expense: await service.receipts.remove(req.auth, req.params.id, req.params.fileId) }));

// /:id/approve, /reject, /delay, /pay and /undo-pay: only for the business that pays
for (const [action, schema] of Object.entries(MOVE_SCHEMAS)) {
  router.post(`/:id/${action}`, id, validateBody(schema), async (req, res) => res.json({ expense: await service.move(req.auth, req.params.id, action, req.body) }));
}

export default router;
