// /api/v1/variations: a client sees their own projects' variations, the owner and Office Admin see all and set the price
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { pictureSchema } from '../materials/materials.schemas.js';
import { priceSchema, requestSchema } from './variations.schemas.js';
import * as service from './variations.service.js';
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
router.put('/:id/price', requireRole('owner', 'office_admin'), id, validateBody(priceSchema), async (req, res) => {
  res.json({ variation: await service.setPrice(req.auth, req.params.id, req.body) });
});
router.post('/:id/photos', id, validateBody(pictureSchema), async (req, res) => res.status(201).json(await photos.start(req.auth, req.params.id, req.body)));
router.post('/:id/photos/:fileId/confirm', id, uuidParam('fileId', 'File'), async (req, res) => {
  res.json({ variation: await photos.confirm(req.auth, req.params.id, req.params.fileId) });
});

export default router;
