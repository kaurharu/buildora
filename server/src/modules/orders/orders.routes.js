// /api/v1/orders: the owner and Office Admin for every project, a supervisor for assigned projects
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { gstRateToday } from '../../lib/gst.js';
import { pageOf } from '../../lib/paging.js';
import { pictureSchema } from '../materials/materials.schemas.js';
import { costCodeSchema, deliverySchema, emailSchema, orderSchema, pricesSchema, replySchema, sendSchema, statusSchema } from './orders.schemas.js';
import * as service from './orders.service.js';
import * as email from './orderEmail.service.js';
import * as delivery from './delivery.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const id = uuidParam('id', 'Order');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { q, status, expected: req.query.expected === '1', ...pageOf(req.query) }));
});
router.post('/', validateBody(orderSchema), async (req, res) => {
  res.status(201).json({ order: await service.create(req.auth, req.body) });
});
// What a new order needs to show a live total
router.get('/defaults', async (req, res) => res.json({ gstRate: await gstRateToday() }));
router.get('/:id', id, async (req, res) => res.json({ order: await service.get(req.auth, req.params.id) }));
router.get('/:id/pdf', id, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.id);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});
router.get('/:id/email', id, async (req, res) => res.json(await email.getDraft(req.auth, req.params.id)));
router.put('/:id/email', id, validateBody(emailSchema), async (req, res) => {
  await email.saveDraft(req.auth, req.params.id, req.body);
  res.status(204).end();
});
router.post('/:id/send', id, validateBody(sendSchema), async (req, res) => {
  res.json({ order: await email.send(req.auth, req.params.id, req.body) });
});
router.get('/:id/emails', id, async (req, res) => res.json(await email.list(req.auth, req.params.id)));
router.post('/:id/emails/sync', id, async (req, res) => res.json(await email.sync(req.auth, req.params.id)));
router.post('/:id/reply', id, validateBody(replySchema), async (req, res) => {
  res.status(201).json(await email.reply(req.auth, req.params.id, req.body));
});
router.put('/:id', id, validateBody(orderSchema), async (req, res) => {
  res.json({ order: await service.update(req.auth, req.params.id, req.body) });
});
router.post('/:id/status', id, validateBody(statusSchema), async (req, res) => {
  res.json({ order: await service.move(req.auth, req.params.id, req.body.action) });
});
router.put('/:id/prices', id, validateBody(pricesSchema), async (req, res) => {
  res.json({ order: await service.updatePrices(req.auth, req.params.id, req.body) });
});
router.put('/:id/cost-code', id, validateBody(costCodeSchema), async (req, res) => {
  res.json({ order: await service.setCostCode(req.auth, req.params.id, req.body.costCodeId) });
});
router.delete('/:id/reminder', id, async (req, res) => {
  res.json({ order: await service.cancelReminder(req.auth, req.params.id) });
});
router.post('/:id/docket', id, validateBody(pictureSchema), async (req, res) => {
  res.status(201).json(await delivery.startDocket(req.auth, req.params.id, req.body));
});
router.put('/:id/delivery', id, validateBody(deliverySchema), async (req, res) => {
  res.json({ order: await delivery.record(req.auth, req.params.id, req.body) });
});
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});

export default router;
