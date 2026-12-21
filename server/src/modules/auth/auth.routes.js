import { Router } from 'express';
import { validateBody } from '../../middleware/validate.js';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { authRateLimit } from '../../middleware/rateLimits.js';
import { loginSchema, adminLoginSchema, changePasswordSchema } from './auth.schemas.js';
import * as service from './auth.service.js';

const router = Router();

// POST /api/v1/auth/login  { email, password, category }
router.post('/login', authRateLimit, validateBody(loginSchema), async (req, res) => {
  res.json(await service.loginWithCategory(req.body));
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

export default router;
