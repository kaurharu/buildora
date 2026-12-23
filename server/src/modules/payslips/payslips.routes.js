// /api/v1/payslips: workers read their own payslips; the office can open any payslip of the business
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { uuidParam } from '../../lib/ids.js';
import { pageOf } from '../../lib/paging.js';
import * as service from './payslips.service.js';

const router = Router();
router.use(authenticate, passwordGate, requireRole('owner', 'office_admin', 'supervisor', 'employee'));
const id = uuidParam('id', 'Payslip');

router.get('/', requireRole('supervisor', 'employee'), async (req, res) => res.json(await service.mine(req.auth, pageOf(req.query))));
router.get('/:id', id, async (req, res) => res.json({ payslip: await service.get(req.auth, req.params.id) }));
router.get('/:id/pdf', id, async (req, res) => {
  const { fileName, file } = await service.pdf(req.auth, req.params.id);
  res.type('application/pdf').set('Content-Disposition', `attachment; filename="${fileName}"`).set('Cache-Control', 'private, no-store').send(file);
});

export default router;
