// /api/v1/projects, /api/v1/stages and /api/v1/jobs
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { createProjectSchema, importStagesSchema, updateProjectSchema, assignSchema, seesOrdersSchema, nameSchema, titleSchema, orderSchema } from './projects.schemas.js';
import * as service from './projects.service.js';

const signedIn = [authenticate, passwordGate];
const admins = requireRole('owner', 'office_admin');
const siteRoles = requireRole('owner', 'office_admin', 'supervisor');

// ---------- Projects ----------
export const projectRoutes = Router();
projectRoutes.use(...signedIn);
const pid = uuidParam('id', 'Project');

projectRoutes.get('/', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = ['planned', 'in_progress', 'completed', 'closed'].includes(req.query.status) ? req.query.status : undefined;
  res.json(await service.list(req.auth, { q, status }));
});
projectRoutes.post('/', admins, validateBody(createProjectSchema), async (req, res) => {
  res.status(201).json(await service.create(req.auth, req.body));
});
projectRoutes.get('/:id', pid, async (req, res) => res.json(await service.get(req.auth, req.params.id)));
projectRoutes.patch('/:id', pid, admins, validateBody(updateProjectSchema), async (req, res) => {
  res.json(await service.update(req.auth, req.params.id, req.body));
});
projectRoutes.delete('/:id', pid, admins, async (req, res) => {
  await service.remove(req.auth, req.params.id);
  res.status(204).end();
});
projectRoutes.post('/:id/complete', pid, admins, async (req, res) => res.json(await service.complete(req.auth, req.params.id)));
projectRoutes.post('/:id/close', pid, requireRole('owner'), async (req, res) => res.json(await service.close(req.auth, req.params.id)));
projectRoutes.post('/:id/assignments', pid, admins, validateBody(assignSchema), async (req, res) => {
  res.json(await service.assign(req.auth, req.params.id, req.body));
});
projectRoutes.delete('/:id/assignments/:userId', pid, uuidParam('userId', 'Person'), admins, async (req, res) => {
  res.json(await service.unassign(req.auth, req.params.id, req.params.userId, { true: true, false: false }[req.query.asClient]));
});
projectRoutes.put('/:id/assignments/:userId/orders', pid, uuidParam('userId', 'Person'), requireRole('owner'), validateBody(seesOrdersSchema), async (req, res) => {
  res.json(await service.changeSeesOrders(req.auth, req.params.id, req.params.userId, req.body.allowed));
});
projectRoutes.post('/:id/stages', pid, siteRoles, validateBody(nameSchema), async (req, res) => {
  res.status(201).json(await service.addStage(req.auth, req.params.id, req.body.name));
});
projectRoutes.post('/:id/stages/import', pid, siteRoles, validateBody(importStagesSchema), async (req, res) => {
  res.status(201).json(await service.importStages(req.auth, req.params.id, req.body.stages));
});
projectRoutes.put('/:id/stages/order', pid, siteRoles, validateBody(orderSchema), async (req, res) => {
  res.json(await service.reorderStages(req.auth, req.params.id, req.body.ids));
});

// ---------- Stages ----------
export const stageRoutes = Router();
stageRoutes.use(...signedIn, siteRoles);
const sid = uuidParam('id', 'Stage');

stageRoutes.patch('/:id', sid, validateBody(nameSchema), async (req, res) => res.json(await service.renameStage(req.auth, req.params.id, req.body.name)));
stageRoutes.delete('/:id', sid, async (req, res) => res.json(await service.deleteStage(req.auth, req.params.id)));
stageRoutes.post('/:id/jobs', sid, validateBody(titleSchema), async (req, res) => {
  res.status(201).json(await service.addJob(req.auth, req.params.id, req.body.title));
});
stageRoutes.put('/:id/done', sid, async (req, res) => res.json(await service.completeStage(req.auth, req.params.id)));
stageRoutes.put('/:id/jobs/order', sid, validateBody(orderSchema), async (req, res) => {
  res.json(await service.reorderJobs(req.auth, req.params.id, req.body.ids));
});

// ---------- Jobs ----------
export const jobRoutes = Router();
jobRoutes.use(...signedIn, siteRoles);
const jid = uuidParam('id', 'Job');

jobRoutes.patch('/:id', jid, validateBody(titleSchema), async (req, res) => res.json(await service.renameJob(req.auth, req.params.id, req.body.title)));
jobRoutes.delete('/:id', jid, async (req, res) => res.json(await service.deleteJob(req.auth, req.params.id)));
jobRoutes.put('/:id/done', jid, async (req, res) => res.json(await service.setJobDone(req.auth, req.params.id, true)));
jobRoutes.delete('/:id/done', jid, async (req, res) => res.json(await service.setJobDone(req.auth, req.params.id, false)));
