// /api/v1/projects/:id/work-packages and /api/v1/work-packages
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { workPackageSchema } from './workPackages.schemas.js';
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
