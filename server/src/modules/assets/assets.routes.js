// /api/v1/assets: the machines, vehicles and tools of the business. The owner and Office Admin manage them.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { readWeek } from '../../lib/dates.js';
import { assetSchema, bookingSchema, CATEGORIES } from './assets.schemas.js';
import * as service from './assets.service.js';
import * as bookings from './bookings.service.js';
import { newCheckSchema } from './checks.schemas.js';
import * as checks from './checks.service.js';
import * as equipment from './equipment.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Asset');

router.get('/', async (req, res) => {
  res.json(await service.list(req.auth, {
    ...pageOf(req.query),
    q: typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '',
    status: req.query.status === 'archived' ? 'archived' : 'active',
    category: CATEGORIES.includes(req.query.category) ? req.query.category : null,
  }));
});

router.post('/', validateBody(assetSchema), async (req, res) => {
  res.status(201).json({ asset: await service.create(req.auth, req.body) });
});

// Bookings: the plan of a week, and the bookings of one machine
router.get('/bookings', async (req, res) => res.json(await bookings.week(req.auth, readWeek(req.query.week))));
router.delete('/bookings/:id', uuidParam('id', 'Booking'), async (req, res) => res.json(await bookings.cancel(req.auth, req.params.id)));
router.get('/:id/checks', id, async (req, res) => res.json(await checks.forAsset(req.auth, req.params.id)));
router.post('/:id/checks', id, validateBody(newCheckSchema), async (req, res) => {
  res.status(201).json({ check: await checks.create(req.auth, req.params.id, req.body) });
});
router.get('/:id/checkouts', id, async (req, res) => res.json(await equipment.forAsset(req.auth, req.params.id)));
router.get('/:id/bookings', id, async (req, res) => res.json(await bookings.forAsset(req.auth, req.params.id)));
router.post('/:id/bookings', id, validateBody(bookingSchema), async (req, res) => {
  res.status(201).json(await bookings.book(req.auth, req.params.id, req.body));
});

router.get('/:id', id, async (req, res) => res.json({ asset: await service.get(req.auth, req.params.id) }));

router.put('/:id', id, validateBody(assetSchema), async (req, res) => {
  res.json({ asset: await service.update(req.auth, req.params.id, req.body) });
});

router.post('/:id/archive', id, async (req, res) => {
  res.json({ asset: await service.setStatus(req.auth, req.params.id, 'archived') });
});

router.post('/:id/restore', id, async (req, res) => {
  res.json({ asset: await service.setStatus(req.auth, req.params.id, 'active') });
});

export default router;
