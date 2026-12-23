// /api/v1/admin: Platform Admin only
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { validateBody } from '../../middleware/validate.js';
import { uuidParam } from '../../lib/ids.js';
import { createTenantSchema, invitePermissionSchema, suspendSchema, tradeCreateSchema, tradeUpdateSchema, planCreateSchema, planUpdateSchema, tenantPlanSchema, templateUpdateSchema, resetByEmailSchema } from './admin.schemas.js';
import * as service from './admin.service.js';
import { taxSettingSchema } from '../taxSettings/taxSettings.schemas.js';
import * as plans from '../plans/plans.service.js';
import * as taxSettings from '../taxSettings/taxSettings.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('platform_admin'));

router.get('/stats', async (req, res) => res.json(await service.stats()));

router.get('/tenants', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
  const status = ['active', 'pending', 'suspended'].includes(req.query.status) ? req.query.status : undefined;
  res.json(await service.listTenants({ q, status }));
});

router.post('/tenants', validateBody(createTenantSchema), async (req, res) => {
  res.status(201).json(await service.createTenant(req.auth, req.body));
});

router.get('/tenants/:id', uuidParam('id', 'Contractor'), async (req, res) => {
  res.json({ tenant: await service.getTenant(req.params.id) });
});

router.post('/tenants/:id/suspend', uuidParam('id', 'Contractor'), validateBody(suspendSchema), async (req, res) => {
  res.json({ tenant: await service.suspendTenant(req.auth, req.params.id, req.body.reason) });
});

// Reactivates a suspended contractor, or activates a pending one
router.post('/tenants/:id/reactivate', uuidParam('id', 'Contractor'), async (req, res) => {
  res.json({ tenant: await service.reactivateTenant(req.auth, req.params.id) });
});
router.post('/tenants/:id/activate', uuidParam('id', 'Contractor'), async (req, res) => {
  res.json({ tenant: await service.reactivateTenant(req.auth, req.params.id) });
});

// May this contractor invite new businesses as subcontractors? (FR-PLT-09)
router.put('/tenants/:id/invite-permission', uuidParam('id', 'Contractor'), validateBody(invitePermissionSchema), async (req, res) => {
  res.json({ tenant: await service.setMayInvite(req.auth, req.params.id, req.body.allowed) });
});

router.post('/tenants/:id/reset-owner-password', uuidParam('id', 'Contractor'), async (req, res) => {
  res.json(await service.resetOwnerPassword(req.auth, req.params.id));
});

router.post('/reset-password', validateBody(resetByEmailSchema), async (req, res) => {
  res.json(await service.resetPasswordByEmail(req.auth, req.body.email));
});

router.get('/trade-categories', async (req, res) => res.json(await service.listTrades()));

router.post('/trade-categories', validateBody(tradeCreateSchema), async (req, res) => {
  res.status(201).json({ trade: await service.createTrade(req.auth, req.body.name) });
});

router.patch('/trade-categories/:id', uuidParam('id', 'Trade'), validateBody(tradeUpdateSchema), async (req, res) => {
  res.json({ trade: await service.updateTrade(req.auth, req.params.id, req.body) });
});

router.get('/invitation-templates', async (req, res) => res.json(await service.listTemplates()));

router.put('/invitation-templates/:roleKey', validateBody(templateUpdateSchema), async (req, res) => {
  res.json({ template: await service.updateTemplate(req.auth, req.params.roleKey, req.body) });
});

router.get('/plans', async (req, res) => res.json(await plans.list()));
router.post('/plans', validateBody(planCreateSchema), async (req, res) => res.status(201).json(await plans.create(req.auth, req.body)));
router.put('/plans/:id', uuidParam('id', 'Plan'), validateBody(planUpdateSchema), async (req, res) => res.json(await plans.update(req.auth, req.params.id, req.body)));
router.put('/tenants/:id/plan', uuidParam('id', 'Contractor'), validateBody(tenantPlanSchema), async (req, res) => {
  await plans.setForTenant(req.auth, req.params.id, req.body);
  res.json({ tenant: await service.getTenant(req.params.id) });
});

router.get('/tax-settings', async (req, res) => res.json(await taxSettings.list()));
router.post('/tax-settings', validateBody(taxSettingSchema), async (req, res) => res.status(201).json(await taxSettings.create(req.auth, req.body)));
router.delete('/tax-settings/:id', uuidParam('id', 'Tax setting'), async (req, res) => res.json(await taxSettings.remove(req.auth, req.params.id)));

export default router;
