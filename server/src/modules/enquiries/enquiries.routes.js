// /api/v1/enquiries (5.16): owner and Office Admin of both businesses
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { todayLocal } from '../../lib/dates.js';
import * as service from './enquiries.service.js';

const emptyToNull = (v) => (v === '' || v === undefined ? null : v);
const body = z.string({ message: 'Write a message' }).trim().min(1, 'Write a message').max(2000, 'Use 2000 characters or fewer');
const enquirySchema = z.object({
  contractorId: z.uuid('Choose a contractor'),
  subject: z.string({ message: 'Write what you need' }).trim().min(3, 'Write what you need').max(100, 'Use 100 characters or fewer'),
  place: z.preprocess(emptyToNull, z.string().trim().max(80, 'Use 80 characters or fewer').nullable()),
  neededFrom: z.preprocess(emptyToNull, z.iso.date('Choose a day').refine((d) => d >= todayLocal(), 'Choose today or a later day').nullable()),
  message: body,
});

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const id = uuidParam('id', 'Enquiry');
router.get('/', async (req, res) => res.json(await service.list(req.auth, { sent: req.query.box === 'sent', ...pageOf(req.query) })));
router.post('/', validateBody(enquirySchema), async (req, res) => res.status(201).json(await service.create(req.auth, req.body)));
router.get('/:id', id, async (req, res) => res.json(await service.get(req.auth, req.params.id)));
router.post('/:id/messages', id, validateBody(z.object({ body })), async (req, res) => res.status(201).json(await service.reply(req.auth, req.params.id, req.body.body)));
router.post('/:id/close', id, async (req, res) => res.json(await service.close(req.auth, req.params.id)));
export default router;
