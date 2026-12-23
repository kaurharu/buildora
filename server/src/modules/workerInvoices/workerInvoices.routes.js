// /api/v1/worker-invoices: an ABN worker bills approved hours; the office reads what came in
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { MOVE_SCHEMAS } from '../payments/moves.js';
import { submitSchema } from './workerInvoices.schemas.js';
import * as service from './workerInvoices.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'employee'));
const worker = requireRole('employee');
const id = uuidParam('id', 'Invoice');

router.get('/ready', worker, async (req, res) => res.json(await service.ready(req.auth)));
router.post('/', worker, validateBody(submitSchema), async (req, res) => res.status(201).json({ invoice: await service.submit(req.auth, req.body) }));
router.post('/:id/withdraw', worker, id, async (req, res) => res.json({ invoice: await service.withdraw(req.auth, req.params.id) }));

// /:id/approve, /reject, /delay, /pay and /undo-pay
const office = requireRole('owner', 'office_admin');
for (const [action, schema] of Object.entries(MOVE_SCHEMAS)) {
  router.post(`/:id/${action}`, office, id, validateBody(schema), async (req, res) => res.json({ invoice: await service.move(req.auth, req.params.id, action, req.body) }));
}

router.get('/', async (req, res) => {
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { status, ...pageOf(req.query) }));
});
router.get('/:id', id, async (req, res) => res.json({ invoice: await service.get(req.auth, req.params.id) }));
router.get('/:id/pdf', id, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.id);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});

export default router;
