// /api/v1/ratings (H5)
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import * as service from './ratings.service.js';

const stars = z.number({ message: 'Choose 1 to 5 stars' }).int('Choose 1 to 5 stars').min(1, 'Choose 1 to 5 stars').max(5, 'Choose 1 to 5 stars');
const ratingSchema = z.object({
  quality: stars, timeliness: stars, communication: stars,
  comment: z.string().trim().max(1000, 'Use 1000 characters or fewer').nullish().transform((v) => v || null),
});

const router = Router();
router.use(authenticate, passwordGate);
const office = requireRole('owner', 'office_admin');
const id = uuidParam('id', 'Job');

router.get('/received', office, async (req, res) => res.json(await service.received(req.auth, pageOf(req.query))));
router.get('/to-rate', requireRole('client'), async (req, res) => res.json(await service.forClient(req.auth, pageOf(req.query))));
router.get('/job/:id', office, id, async (req, res) => res.json(await service.forJob(req.auth, req.params.id)));
router.put('/job/:id', requireRole('owner', 'office_admin', 'client'), id, validateBody(ratingSchema), async (req, res) => {
  res.json({ rating: await service.rate(req.auth, req.params.id, req.body) });
});

export default router;
