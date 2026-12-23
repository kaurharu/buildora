// /api/v1/projects/:id/work-packages and /api/v1/work-packages (our own projects),
// and /api/v1/jobs-for-others (work that another contractor gave us)
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import { acceptSchema, cancelSchema, costCodeSchema, declineSchema, workPackageSchema } from './workPackages.schemas.js';
import * as service from './workPackages.service.js';

const signedIn = [authenticate, passwordGate];
const office = requireRole('owner', 'office_admin');
const siteRoles = requireRole('owner', 'office_admin', 'supervisor');

export const projectPackageRoutes = Router();
const pid = uuidParam('id', 'Project');
projectPackageRoutes.get('/:id/work-packages', signedIn, siteRoles, pid, async (req, res) => res.json(await service.list(req.auth, req.params.id)));
projectPackageRoutes.post('/:id/work-packages', signedIn, office, pid, validateBody(workPackageSchema), async (req, res) => {
  res.status(201).json({ workPackage: await service.create(req.auth, req.params.id, req.body) });
});

export const packageRoutes = Router();
packageRoutes.use(signedIn, office);
const id = uuidParam('id', 'Trade');
packageRoutes.get('/:id', id, async (req, res) => res.json({ workPackage: await service.get(req.auth, req.params.id) }));
packageRoutes.put('/:id', id, validateBody(workPackageSchema), async (req, res) => {
  res.json({ workPackage: await service.update(req.auth, req.params.id, req.body) });
});
packageRoutes.delete('/:id', id, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
packageRoutes.put('/:id/cost-code', id, validateBody(costCodeSchema), async (req, res) => {
  res.json({ workPackage: await service.setCostCode(req.auth, req.params.id, req.body.costCodeId) });
});
const step = (name) => async (req, res) => res.json({ workPackage: await service.step(req.auth, req.params.id, name, name === 'cancel' ? req.body : {}) });
packageRoutes.post('/:id/send', id, step('send'));
packageRoutes.post('/:id/withdraw', id, step('withdraw'));
packageRoutes.post('/:id/cancel', id, validateBody(cancelSchema), step('cancel'));
packageRoutes.post('/:id/reopen', id, step('reopen'));

export const otherJobRoutes = Router();
otherJobRoutes.use(signedIn, office);
const jobId = uuidParam('id', 'Job');
const jobStep = (name) => async (req, res) => res.json({ job: await service.jobStep(req.auth, req.params.id, name, ['accept', 'decline'].includes(name) ? req.body : {}) });
otherJobRoutes.get('/', async (req, res) => res.json(await service.listJobs(req.auth, req.query.group, pageOf(req.query))));
otherJobRoutes.get('/:id', jobId, async (req, res) => res.json({ job: await service.getJob(req.auth, req.params.id) }));
otherJobRoutes.post('/:id/accept', jobId, validateBody(acceptSchema), jobStep('accept'));
otherJobRoutes.post('/:id/decline', jobId, validateBody(declineSchema), jobStep('decline'));
otherJobRoutes.post('/:id/start', jobId, jobStep('start'));
otherJobRoutes.post('/:id/complete', jobId, jobStep('complete'));
