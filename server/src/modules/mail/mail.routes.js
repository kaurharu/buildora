// /api/v1/mail-connections: my own mailbox, for people who can order
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './mail.service.js';

const startSchema = z.object({ provider: z.enum(['gmail', 'microsoft'], 'Choose Gmail or Microsoft 365') });
const finishSchema = z.object({ code: z.string().min(1).max(4000), state: z.string().min(1).max(200) });

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));

router.get('/', async (req, res) => res.json(await service.get(req.auth)));
router.post('/start', validateBody(startSchema), async (req, res) => res.json(await service.start(req.auth, req.body.provider)));
router.post('/finish', validateBody(finishSchema), async (req, res) => res.json(await service.finish(req.auth, req.body)));
router.delete('/', async (req, res) => {
  await service.disconnect(req.auth);
  res.status(204).end();
});

export default router;
