// /api/v1/variations: a client sees their own projects' variations, the owner and Office Admin see all and set the price
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { pictureSchema } from '../materials/materials.schemas.js';
import { acceptSchema, approveSchema, declineSchema, priceSchema, rejectSchema, requestSchema } from './variations.schemas.js';
import * as service from './variations.service.js';
import { decide } from './decisions.service.js';
import * as photos from './variationPhotos.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'client'));
const id = uuidParam('id', 'Variation');

router.get('/', async (req, res) => {
  const status = service.STATUSES.includes(req.query.status) ? req.query.status : null;
  res.json(await service.list(req.auth, { status, ...pageOf(req.query) }));
});
router.post('/', validateBody(requestSchema), async (req, res) => res.status(201).json({ variation: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ variation: await service.get(req.auth, req.params.id) }));
const admins = requireRole('owner', 'office_admin');
const clients = requireRole('client');
router.put('/:id/price', admins, id, validateBody(priceSchema), async (req, res) => {
  res.json({ variation: await service.setPrice(req.auth, req.params.id, req.body) });
});
const answer = (status) => async (req, res) => res.json({ variation: await decide(req.auth, req.params.id, { ...req.body, status }) });
router.post('/:id/accept', clients, id, validateBody(acceptSchema), answer('approved'));
router.post('/:id/decline', clients, id, validateBody(declineSchema), answer('declined'));
router.post('/:id/approve', admins, id, validateBody(approveSchema), answer('approved'));
router.post('/:id/reject', admins, id, validateBody(rejectSchema), answer('rejected'));
router.post('/:id/photos', id, validateBody(pictureSchema), async (req, res) => res.status(201).json(await photos.start(req.auth, req.params.id, req.body)));
router.post('/:id/photos/:fileId/confirm', id, uuidParam('fileId', 'File'), async (req, res) => {
  res.json({ variation: await photos.confirm(req.auth, req.params.id, req.params.fileId) });
});

export default router;
