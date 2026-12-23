// /api/v1/users: staff logins (Builder Owner and Office Admin)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { accessSchema, createUserSchema, updateUserSchema } from './users.schemas.js';
import * as service from './users.service.js';
import { STAFF_ROLES } from './users.repository.js';
import * as invitations from '../people/teamInvitations.js';
import { contactsOfStaff } from '../profile/profile.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'User');

router.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const role = STAFF_ROLES.includes(req.query.role) ? req.query.role : undefined;
  const status = ['active', 'deactivated'].includes(req.query.status) ? req.query.status : undefined;
  res.json(await service.list(req.auth, { q, role, status }));
});

router.post('/', validateBody(createUserSchema), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.body));
});

router.get('/invitations', async (req, res) => res.json(await invitations.listOpen(req.auth)));
router.delete('/invitations/:id', uuidParam('id', 'Invitation'), async (req, res) => {
  await invitations.cancel(req.auth, req.params.id);
  res.status(204).end();
});

router.get('/:id', id, async (req, res) => res.json({ user: await service.get(req.auth, req.params.id) }));

router.patch('/:id', id, validateBody(updateUserSchema), async (req, res) => {
  res.json({ user: await service.update(req.auth, req.params.id, req.body) });
});

// What an Office Admin or supervisor may open: only the owner decides
router.put('/:id/access', id, requireRole('owner'), validateBody(accessSchema), async (req, res) => {
  res.json({ user: await service.setAccess(req.auth, req.params.id, req.body) });
});

// CR-03: the employer sees a staff member's emergency contacts
router.get('/:id/emergency-contacts', id, async (req, res) => res.json(await contactsOfStaff(req.auth, req.params.id)));

router.post('/:id/deactivate', id, async (req, res) => {
  res.json({ user: await service.setStatus(req.auth, req.params.id, 'deactivated') });
});

router.post('/:id/reactivate', id, async (req, res) => {
  res.json({ user: await service.setStatus(req.auth, req.params.id, 'active') });
});

router.post('/:id/reset-password', id, async (req, res) => {
  res.json(await service.reset(req.auth, req.params.id));
});

export default router;
