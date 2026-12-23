// /api/v1/marketing: brochures of a business (J1). /api/v1/admin/pdf-templates: the templates (J3), Platform Admin only.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { brochureSchema, portfolioSchema, profileSchema, templateSchema } from './marketing.schemas.js';
import * as service from './marketing.service.js';
import * as templates from './templates.service.js';

const sendPdf = (res, fileName, file) =>
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin'));
const projectId = uuidParam('projectId', 'Project');
router.get('/', async (req, res) => res.json(await service.overview(req.auth)));
router.put('/business', validateBody(profileSchema), async (req, res) => res.json(await service.saveProfile(req.auth, req.body)));
router.get('/projects/:projectId', projectId, async (req, res) => res.json(await service.get(req.auth, req.params.projectId)));
router.put('/projects/:projectId', projectId, validateBody(brochureSchema), async (req, res) => res.json(await service.save(req.auth, req.params.projectId, req.body)));
router.get('/projects/:projectId/pdf', projectId, async (req, res) => sendPdf(res, 'Brochure.pdf', await service.pdf(req.auth, req.params.projectId)));
router.post('/portfolio/pdf', validateBody(portfolioSchema), async (req, res) => sendPdf(res, 'Portfolio.pdf', await service.portfolio(req.auth, req.body)));
export default router;

export const pdfTemplateRoutes = Router();
pdfTemplateRoutes.use(authenticate, passwordGate, requireRole('platform_admin'));
const id = uuidParam('id', 'Template');
pdfTemplateRoutes.get('/', async (req, res) => res.json(await templates.list()));
pdfTemplateRoutes.post('/', validateBody(templateSchema), async (req, res) => res.status(201).json(await templates.save(req.auth, null, req.body)));
// Prints what is on the screen, saved or not
pdfTemplateRoutes.post('/preview', validateBody(templateSchema), async (req, res) => sendPdf(res, 'Template.pdf', await templates.preview(req.body)));
pdfTemplateRoutes.put('/:id', id, validateBody(templateSchema), async (req, res) => res.json(await templates.save(req.auth, req.params.id, req.body)));
pdfTemplateRoutes.post('/:id/publish', id, async (req, res) => res.json(await templates.setPublished(req.auth, req.params.id, true)));
pdfTemplateRoutes.post('/:id/unpublish', id, async (req, res) => res.json(await templates.setPublished(req.auth, req.params.id, false)));
