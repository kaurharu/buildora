// /api/v1/me: My profile. Personal (FR-USR-08), Business (09), Licences (10), Emergency contacts (11).
// Every signed-in user edits only their own details.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { query } from '../../db/pool.js';
import { personalSchema, businessSchema, licenceSchema, licenceFileSchema, logoSchema, avatarSchema, contactSchema } from './profile.schemas.js';
import * as service from './profile.service.js';
import * as logo from './logo.service.js';
import * as avatar from './avatar.service.js';

const router = Router();
router.use(authenticate, passwordGate);
const staffRoles = requireRole('owner', 'office_admin', 'supervisor', 'employee');

// ---------- Personal ----------
const view = (u) => ({
  fullName: u.full_name,
  preferredName: u.preferred_name,
  email: u.email,
  phone: u.phone,
  homeAddress: u.home_address,
});

router.get('/profile', async (req, res) => {
  const { rows } = await query(`SELECT full_name, preferred_name, email, phone, home_address FROM users WHERE id = $1`, [req.auth.userId]);
  res.json({ profile: view(rows[0]) });
});

router.patch('/profile', validateBody(personalSchema), async (req, res) => {
  const { fullName, preferredName, phone, homeAddress } = req.body;
  const { rows } = await query(
    `UPDATE users SET full_name = $2, preferred_name = $3, phone = $4, home_address = $5
      WHERE id = $1 RETURNING full_name, preferred_name, email, phone, home_address`,
    [req.auth.userId, fullName, preferredName, phone, homeAddress],
  );
  // The business of a client shows its own copy of the name and phone
  if (req.auth.role === 'client') await query('UPDATE client_profiles SET full_name = $3, phone = $4 WHERE tenant_id = $1 AND user_id = $2', [req.auth.tenantId, req.auth.userId, fullName, phone]);
  res.json({ profile: view(rows[0]) });
});

// ---------- Business ----------
router.get('/business', async (req, res) => res.json(await service.getBusiness(req.auth)));
router.put('/business', validateBody(businessSchema), async (req, res) => res.json(await service.updateBusiness(req.auth, req.body)));

// ---------- Profile picture (every role, also the Platform Admin) ----------
router.get('/avatar', async (req, res) => res.json(await avatar.get(req.auth)));
router.post('/avatar', validateBody(avatarSchema), async (req, res) => res.status(201).json(await avatar.start(req.auth, req.body)));
router.post('/avatar/:fileId/confirm', uuidParam('fileId', 'File'), async (req, res) => res.json(await avatar.confirm(req.auth, req.params.fileId)));
router.delete('/avatar', async (req, res) => res.json(await avatar.remove(req.auth)));

// ---------- Logo of the business ----------
const owner = requireRole('owner');
router.get('/logo', requireRole('owner', 'office_admin'), async (req, res) => res.json(await logo.get(req.auth)));
router.post('/logo', owner, validateBody(logoSchema), async (req, res) => res.status(201).json(await logo.start(req.auth, req.body)));
router.post('/logo/:fileId/confirm', owner, uuidParam('fileId', 'File'), async (req, res) => res.json(await logo.confirm(req.auth, req.params.fileId)));
router.delete('/logo', owner, async (req, res) => res.json(await logo.remove(req.auth)));

// ---------- Licences and credentials ----------
const lid = uuidParam('id', 'Licence');
router.get('/licences', staffRoles, async (req, res) => res.json(await service.listLicences(req.auth)));
router.post('/licences', staffRoles, validateBody(licenceSchema), async (req, res) => {
  res.status(201).json(await service.addLicence(req.auth, req.body));
});
router.put('/licences/:id', staffRoles, lid, validateBody(licenceSchema), async (req, res) => {
  res.json(await service.updateLicence(req.auth, req.params.id, req.body));
});
router.delete('/licences/:id', staffRoles, lid, async (req, res) => {
  await service.deleteLicence(req.auth, req.params.id);
  res.status(204).end();
});
router.post('/licences/:id/file', staffRoles, lid, validateBody(licenceFileSchema), async (req, res) => {
  res.status(201).json(await service.startLicenceFile(req.auth, req.params.id, req.body));
});
router.post('/licences/:id/file/:fileId/confirm', staffRoles, lid, uuidParam('fileId', 'File'), async (req, res) => {
  res.json(await service.confirmLicenceFile(req.auth, req.params.id, req.params.fileId));
});

// ---------- Emergency contacts ----------
const cid = uuidParam('id', 'Contact');
router.get('/emergency-contacts', staffRoles, async (req, res) => res.json(await service.listContacts(req.auth.userId)));
router.post('/emergency-contacts', staffRoles, validateBody(contactSchema), async (req, res) => {
  res.status(201).json(await service.addContact(req.auth, req.body));
});
router.put('/emergency-contacts/:id', staffRoles, cid, validateBody(contactSchema), async (req, res) => {
  res.json(await service.updateContact(req.auth, req.params.id, req.body));
});
router.delete('/emergency-contacts/:id', staffRoles, cid, async (req, res) => {
  res.json(await service.deleteContact(req.auth, req.params.id));
});

export default router;
