// /api/v1/expense-claims and /api/v1/expense-categories
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { MOVE_SCHEMAS } from '../payments/moves.js';
import { categorySchema, claimSchema, costCodeSchema, receiptSchema } from './expenses.schemas.js';
import * as categories from './categories.service.js';
import * as claims from './claims.service.js';
import * as receipts from './receipts.service.js';

const worker = requireRole('employee', 'supervisor');

export const claimRoutes = Router();
claimRoutes.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'employee', 'supervisor'));
const id = uuidParam('id', 'Claim');
const fileId = uuidParam('fileId', 'File');

claimRoutes.get('/options', worker, async (req, res) => res.json(await claims.options(req.auth)));
claimRoutes.get('/', async (req, res) => {
  const status = claims.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await claims.list(req.auth, { status, ...pageOf(req.query) }));
});
claimRoutes.post('/', worker, validateBody(claimSchema), async (req, res) => res.status(201).json({ claim: await claims.create(req.auth, req.body) }));
claimRoutes.get('/:id', id, async (req, res) => res.json({ claim: await claims.get(req.auth, req.params.id) }));
claimRoutes.put('/:id', worker, id, validateBody(claimSchema), async (req, res) => res.json({ claim: await claims.update(req.auth, req.params.id, req.body) }));
claimRoutes.delete('/:id', worker, id, async (req, res) => {
  await claims.remove(req.auth, req.params.id);
  res.status(204).end();
});
claimRoutes.post('/:id/submit', worker, id, async (req, res) => res.json({ claim: await claims.submit(req.auth, req.params.id) }));
claimRoutes.post('/:id/take-back', worker, id, async (req, res) => res.json({ claim: await claims.takeBack(req.auth, req.params.id) }));
claimRoutes.post('/:id/receipts', worker, id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await receipts.start(req.auth, req.params.id, req.body)));
claimRoutes.post('/:id/receipts/:fileId/confirm', worker, id, fileId, async (req, res) => res.json({ claim: await receipts.confirm(req.auth, req.params.id, req.params.fileId) }));
claimRoutes.delete('/:id/receipts/:fileId', worker, id, fileId, async (req, res) => res.json({ claim: await receipts.remove(req.auth, req.params.id, req.params.fileId) }));

// /:id/approve, /reject, /delay, /pay and /undo-pay
const office = requireRole('owner', 'office_admin');
for (const [action, schema] of Object.entries(MOVE_SCHEMAS)) {
  claimRoutes.post(`/:id/${action}`, office, id, validateBody(schema), async (req, res) => res.json({ claim: await claims.move(req.auth, req.params.id, action, req.body) }));
}
claimRoutes.put('/:id/cost-code', office, id, validateBody(costCodeSchema), async (req, res) => res.json({ claim: await claims.setCostCode(req.auth, req.params.id, req.body) }));

export const categoryRoutes = Router();
categoryRoutes.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const categoryId = uuidParam('id', 'Category');
categoryRoutes.get('/', async (req, res) => res.json(await categories.list(req.auth)));
categoryRoutes.post('/', validateBody(categorySchema), async (req, res) => res.status(201).json(await categories.create(req.auth, req.body)));
categoryRoutes.post('/starter', async (req, res) => res.status(201).json(await categories.addStarter(req.auth)));
categoryRoutes.put('/:id', categoryId, validateBody(categorySchema), async (req, res) => res.json(await categories.update(req.auth, req.params.id, req.body)));
categoryRoutes.post('/:id/archive', categoryId, async (req, res) => res.json(await categories.setStatus(req.auth, req.params.id, 'archived')));
categoryRoutes.post('/:id/restore', categoryId, async (req, res) => res.json(await categories.setStatus(req.auth, req.params.id, 'active')));
