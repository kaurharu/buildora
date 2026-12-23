// /api/v1/contractors (the directory) and /api/v1/subcontractors (my own list): owner and Office Admin
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { pageOf } from '../../lib/paging.js';
import { uuidParam } from '../../lib/ids.js';
import { addSchema, expireSchema, notesSchema } from './subcontractors.schemas.js';
import { createTenantSchema } from '../admin/admin.schemas.js';
import * as invites from './invite.service.js';
import * as service from './subcontractors.service.js';

const office = [authenticate, passwordGate, requireRole('owner', 'office_admin')];
const searchText = (req) => (typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '');

export const directoryRoutes = Router();
directoryRoutes.use(office);
directoryRoutes.get('/', async (req, res) => {
  const trade = z.uuid().safeParse(req.query.trade);
  res.json(await service.directory(req.auth, { q: searchText(req), tradeId: trade.data, ...pageOf(req.query) }));
});
directoryRoutes.get('/trades', async (req, res) => res.json(await service.trades(req.auth)));

export const subcontractorRoutes = Router();
subcontractorRoutes.use(office);
const id = uuidParam('id', 'Subcontractor');
const inviteSchema = createTenantSchema.omit({ temporaryPassword: true });
subcontractorRoutes.get('/', async (req, res) => {
  const status = req.query.status === 'expired' ? 'expired' : 'active';
  const page = await service.list(req.auth, { q: searchText(req), status, ...pageOf(req.query) });
  res.json({ ...page, mayInvite: await invites.mayInvite(req.auth.tenantId) });
});
subcontractorRoutes.post('/', validateBody(addSchema), async (req, res) => {
  res.status(201).json({ subcontractor: await service.add(req.auth, req.body.contractorId) });
});
// A new business, or one that is already on Buildora with this email (then invitation is null)
subcontractorRoutes.post('/invite', validateBody(inviteSchema), async (req, res) => {
  res.status(201).json(await invites.invite(req.auth, req.body));
});
subcontractorRoutes.get('/:id', id, async (req, res) => res.json({ subcontractor: await service.get(req.auth, req.params.id) }));
subcontractorRoutes.put('/:id/notes', id, validateBody(notesSchema), async (req, res) => {
  res.json({ subcontractor: await service.saveNotes(req.auth, req.params.id, req.body.notes) });
});
subcontractorRoutes.post('/:id/expire', id, validateBody(expireSchema), async (req, res) => {
  res.json({ subcontractor: await service.expire(req.auth, req.params.id, req.body.reason) });
});
subcontractorRoutes.post('/:id/unexpire', id, async (req, res) => res.json({ subcontractor: await service.unexpire(req.auth, req.params.id) }));
