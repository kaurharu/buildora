// /api/v1/messages: the office lists every conversation; a worker only has their own
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { readSchema, sendSchema } from './messages.schemas.js';
import * as service from './messages.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee'));
const staffId = uuidParam('staffId', 'Conversation');
const messageId = (value) => (/^\d{1,18}$/.test(value ?? '') ? value : null);

router.get('/', requireRole('owner', 'office_admin'), async (req, res) => res.json(await service.list(req.auth)));
router.get('/:staffId', staffId, async (req, res) =>
  res.json(await service.get(req.auth, req.params.staffId, { before: messageId(req.query.before), after: messageId(req.query.after) })));
router.post('/:staffId', staffId, validateBody(sendSchema), async (req, res) => res.status(201).json({ message: await service.send(req.auth, req.params.staffId, req.body) }));
router.post('/:staffId/read', staffId, validateBody(readSchema), async (req, res) => {
  await service.markRead(req.auth, req.params.staffId, req.body);
  res.status(204).end();
});

export default router;
