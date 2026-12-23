// /api/v1/hires (G4): equipment from hire companies, for the owner and Office Admin
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { emailSchema } from '../orders/orders.schemas.js';
import { costCodeSchema, hireSchema, quoteSchema, returnSchema } from './hires.schemas.js';
import * as service from './hires.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Hire');
const send = (res, hire) => res.json({ hire });

router.get('/', async (req, res) => res.json(await service.list(req.auth, req.query.group)));
router.get('/choices', async (req, res) => res.json(await service.choices(req.auth)));
router.post('/', validateBody(hireSchema), async (req, res) => res.status(201).json({ hire: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => send(res, await service.get(req.auth, req.params.id)));
router.put('/:id', id, validateBody(hireSchema), async (req, res) => send(res, await service.update(req.auth, req.params.id, req.body)));
router.get('/:id/email', id, async (req, res) => res.json(await service.getEmail(req.auth, req.params.id)));
router.post('/:id/send', id, validateBody(emailSchema), async (req, res) => send(res, await service.sendRequest(req.auth, req.params.id, req.body)));
router.post('/:id/asked', id, async (req, res) => send(res, await service.markAsked(req.auth, req.params.id)));
router.put('/:id/quote', id, validateBody(quoteSchema), async (req, res) => send(res, await service.setQuote(req.auth, req.params.id, req.body)));
router.post('/:id/book', id, validateBody(quoteSchema), async (req, res) => send(res, await service.book(req.auth, req.params.id, req.body)));
router.post('/:id/return', id, validateBody(returnSchema), async (req, res) => send(res, await service.giveBack(req.auth, req.params.id, req.body)));
router.post('/:id/cancel', id, async (req, res) => send(res, await service.cancel(req.auth, req.params.id)));
router.put('/:id/cost-code', id, validateBody(costCodeSchema), async (req, res) => send(res, await service.setCostCode(req.auth, req.params.id, req.body)));

export default router;
