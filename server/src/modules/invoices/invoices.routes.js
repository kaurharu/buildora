// /api/v1/invoices: the owner and Office Admin write and issue invoices; a client reads the ones issued to them
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { cancelSchema, invoiceSchema, paidSchema } from './invoices.schemas.js';
import * as service from './invoices.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'client'));
const admins = requireRole('owner', 'office_admin');
const id = uuidParam('id', 'Invoice');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { q, status, ...pageOf(req.query) }));
});
router.get('/defaults/:projectId', admins, uuidParam('projectId', 'Project'), async (req, res) => res.json(await service.defaults(req.auth, req.params.projectId)));
router.post('/', admins, validateBody(invoiceSchema), async (req, res) => res.status(201).json({ invoice: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ invoice: await service.get(req.auth, req.params.id) }));
router.get('/:id/pdf', id, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.id);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});
router.put('/:id', admins, id, validateBody(invoiceSchema), async (req, res) => res.json({ invoice: await service.update(req.auth, req.params.id, req.body) }));
router.post('/:id/issue', admins, id, async (req, res) => res.json({ invoice: await service.issue(req.auth, req.params.id) }));
router.post('/:id/paid', admins, id, validateBody(paidSchema), async (req, res) => res.json({ invoice: await service.markPaid(req.auth, req.params.id, req.body) }));
router.delete('/:id/paid', admins, id, async (req, res) => res.json({ invoice: await service.undoPaid(req.auth, req.params.id) }));
router.post('/:id/cancel', admins, id, validateBody(cancelSchema), async (req, res) => res.json({ invoice: await service.cancel(req.auth, req.params.id, req.body) }));
router.delete('/:id', admins, id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export default router;
