// /api/v1/projects/{id}/specs, /api/v1/spec-items/{id}, /api/v1/stage-templates, /api/v1/spec-templates
import { Router } from 'express';
import { authenticate, passwordGate } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { dimensionsSchema, specItemSchema, specItemUpdateSchema, saveTemplateSchema, applyTemplateSchema } from './specs.schemas.js';
import * as service from './specs.service.js';
import * as specTemplates from './specTemplates.service.js';

const signedIn = [authenticate, passwordGate];
const pid = uuidParam('id', 'Project');

// Mounted on /projects next to the project routes, so sign-in is checked per route here
export const projectSpecRoutes = Router();
projectSpecRoutes.get('/:id/specs', ...signedIn, pid, async (req, res) => res.json(await service.getSpecs(req.auth, req.params.id)));
projectSpecRoutes.put('/:id/dimensions', ...signedIn, pid, validateBody(dimensionsSchema), async (req, res) => {
  res.json(await service.updateDimensions(req.auth, req.params.id, req.body));
});
projectSpecRoutes.post('/:id/spec-items', ...signedIn, pid, validateBody(specItemSchema), async (req, res) => {
  res.status(201).json(await service.addItem(req.auth, req.params.id, req.body));
});
projectSpecRoutes.post('/:id/apply-template', ...signedIn, pid, validateBody(applyTemplateSchema), async (req, res) => {
  res.json(await service.applyTemplate(req.auth, req.params.id, req.body.templateId));
});
projectSpecRoutes.post('/:id/apply-spec-template', ...signedIn, pid, validateBody(applyTemplateSchema), async (req, res) => {
  res.json(await specTemplates.apply(req.auth, req.params.id, req.body.templateId));
});

export const specItemRoutes = Router();
specItemRoutes.use(...signedIn);
const sid = uuidParam('id', 'Specification item');
specItemRoutes.patch('/:id', sid, validateBody(specItemUpdateSchema), async (req, res) => res.json(await service.updateItem(req.auth, req.params.id, req.body)));
specItemRoutes.delete('/:id', sid, async (req, res) => res.json(await service.deleteItem(req.auth, req.params.id)));

export const templateRoutes = Router();
templateRoutes.use(...signedIn);
templateRoutes.get('/', async (req, res) => res.json(await service.listTemplates(req.auth)));
templateRoutes.post('/', validateBody(saveTemplateSchema), async (req, res) => res.status(201).json(await service.saveTemplate(req.auth, req.body)));
templateRoutes.delete('/:id', uuidParam('id', 'Template'), async (req, res) => res.json(await service.deleteTemplate(req.auth, req.params.id)));

export const specTemplateRoutes = Router();
specTemplateRoutes.use(...signedIn);
specTemplateRoutes.get('/', async (req, res) => res.json(await specTemplates.list(req.auth)));
specTemplateRoutes.post('/', validateBody(saveTemplateSchema), async (req, res) => res.status(201).json(await specTemplates.save(req.auth, req.body)));
specTemplateRoutes.delete('/:id', uuidParam('id', 'Template'), async (req, res) => res.json(await specTemplates.remove(req.auth, req.params.id)));
