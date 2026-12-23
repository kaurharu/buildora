// /api/v1/toolbox-talks (I2)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { receiptSchema } from '../expenses/expenses.schemas.js';
import { attendeeSchema, newTalkSchema, talkSchema } from './toolboxTalks.schemas.js';
import * as service from './toolboxTalks.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor'));
const id = uuidParam('id', 'Toolbox talk');
const attendeeId = uuidParam('attendeeId', 'Signature');
const fileId = uuidParam('fileId', 'File');

router.get('/', async (req, res) => res.json(await service.list(req.auth, pageOf(req.query))));
router.post('/', validateBody(newTalkSchema), async (req, res) => res.status(201).json({ talk: await service.create(req.auth, req.body) }));
router.get('/:id', id, async (req, res) => res.json({ talk: await service.get(req.auth, req.params.id) }));
router.put('/:id', id, validateBody(talkSchema), async (req, res) => res.json({ talk: await service.update(req.auth, req.params.id, req.body) }));
router.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
router.post('/:id/finish', id, async (req, res) => res.json({ talk: await service.finish(req.auth, req.params.id) }));
router.post('/:id/attendees', id, validateBody(attendeeSchema), async (req, res) => res.status(201).json({ talk: await service.addAttendee(req.auth, req.params.id, req.body) }));
router.delete('/:id/attendees/:attendeeId', id, attendeeId, async (req, res) => res.json({ talk: await service.removeAttendee(req.auth, req.params.id, req.params.attendeeId) }));
router.post('/:id/photos', id, validateBody(receiptSchema), async (req, res) => res.status(201).json(await service.photos.start(req.auth, req.params.id, req.body)));
router.post('/:id/photos/:fileId/confirm', id, fileId, async (req, res) => res.json({ talk: await service.photos.confirm(req.auth, req.params.id, req.params.fileId) }));
router.delete('/:id/photos/:fileId', id, fileId, async (req, res) => res.json({ talk: await service.photos.remove(req.auth, req.params.id, req.params.fileId) }));

export default router;
