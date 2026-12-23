import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { authRateLimit } from '../../middleware/rateLimits.js';
import { uuidParam } from '../../lib/ids.js';
import { loginSchema, clientLoginSchema, adminLoginSchema, changePasswordSchema, codeSchema, switchSchema } from './auth.schemas.js';
import * as service from './auth.service.js';
import * as workspaces from './workspaces.service.js';

const router = Router();

// POST /api/v1/auth/login  { email, password, category }
router.post('/login', authRateLimit, validateBody(loginSchema), async (req, res) => {
  res.json(await service.loginWithCategory(req.body));
});

// POST /api/v1/auth/client/login  { email, password, code? }
router.post('/client/login', authRateLimit, validateBody(clientLoginSchema), async (req, res) => {
  res.json(await service.loginAsClient(req.body));
});

// POST /api/v1/auth/admin/login  { email, password }
router.post('/admin/login', authRateLimit, validateBody(adminLoginSchema), async (req, res) => {
  res.json(await service.loginAsPlatformAdmin(req.body));
});

// Allowed before the first password change (the password gate comes after these)
router.post('/change-password', authRateLimit, authenticate, validateBody(changePasswordSchema), async (req, res) => {
  res.json(await service.changePassword(req.auth, req.body));
});

router.post('/logout', authenticate, (req, res) => {
  res.status(204).end();
});

// GET /api/v1/auth/me
router.get('/me', authenticate, passwordGate, async (req, res) => {
  res.json(await service.currentUser(req.auth));
});

// "Working with" (A5): one login, several businesses
const member = [authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee', 'client')];
const invitationId = uuidParam('id', 'Invitation');
router.get('/workspaces', member, async (req, res) => res.json(await workspaces.list(req.auth)));
router.post('/switch-workspace', member, validateBody(switchSchema), async (req, res) => res.json(await workspaces.switchTo(req.auth, req.body)));
router.post('/team-invitations/:id/accept', authRateLimit, member, invitationId, validateBody(codeSchema), async (req, res) => res.json(await workspaces.acceptInvitation(req.auth, req.params.id, req.body.code)));
router.post('/team-invitations/:id/decline', member, invitationId, async (req, res) => res.json(await workspaces.declineInvitation(req.auth, req.params.id)));

export default router;
