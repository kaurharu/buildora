// /api/v1/export: the owner takes all data of the business along (K7)
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { authRateLimit } from '../../middleware/rateLimits.js';
import { validateBody } from '../../middleware/validate.js';
import * as service from './export.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner'));

const password = z.string({ message: 'Enter your password' }).min(1, 'Enter your password').max(200);
const stopped = (res) => (err) => {
  if (!res.headersSent) throw err;
  // The download had begun, so no error message can be sent any more. The browser shows a broken download.
  console.error(`Export stopped: ${err.message}`);
  res.destroy();
};

router.get('/', async (req, res) => res.json(await service.overview(req.auth)));
router.post('/lists', authRateLimit, validateBody(z.object({ password })), async (req, res) => {
  await service.checkOwner(req.auth, req.body.password);
  await service.sendLists(req.auth, res).catch(stopped(res));
});
router.post('/files', authRateLimit, validateBody(z.object({ password, projectId: z.uuid().nullable() })), async (req, res) => {
  await service.checkOwner(req.auth, req.body.password);
  await service.sendFiles(req.auth, req.body.projectId, res).catch(stopped(res));
});

export default router;
