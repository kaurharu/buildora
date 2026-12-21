// GET /api/v1/compliance: licences, tickets and insurance across the business (feature 1.18).
// Owner and Office Admin see every active staff member's credentials, expired and expiring first.
import { Router } from 'express';
import { authenticate, passwordGate, requireRole } from '../../middleware/authenticate.js';
import { query } from '../../db/pool.js';
import { todayLocal, addDays, daysBetween } from '../../lib/dates.js';
import { expiryStatus, EXPIRING_DAYS } from '../profile/profile.service.js';

const router = Router();
const ORDER = { expired: 0, expiring: 1, valid: 2, no_expiry: 3 };
const STATUSES = Object.keys(ORDER);

router.get('/', authenticate, passwordGate, requireRole('owner', 'office_admin'), async (req, res) => {
  const today = todayLocal();
  // Personal credentials of people who work here, plus credentials kept for this business
  const { rows } = await query(
    `SELECT l.id, l.type, l.number, l.expires_on, l.tenant_id, l.file_id IS NOT NULL AND f.status = 'ready' AS has_file,
            u.id AS user_id, u.full_name, m.role, m.employee_type
       FROM user_licences l
       JOIN memberships m ON m.user_id = l.user_id AND m.tenant_id = $1 AND m.status = 'active'
                          AND m.role IN ('owner', 'office_admin', 'supervisor', 'employee')
       JOIN users u ON u.id = l.user_id AND u.status = 'active'
       LEFT JOIN files f ON f.id = l.file_id AND f.deleted_at IS NULL
      WHERE l.tenant_id IS NULL OR l.tenant_id = $1`,
    [req.auth.tenantId],
  );
  let items = rows.map((r) => ({
    id: r.id,
    type: r.type,
    number: r.number,
    expiresOn: r.expires_on,
    status: expiryStatus(r.expires_on, today),
    daysLeft: r.expires_on ? daysBetween(today, r.expires_on) : null,
    forBusiness: Boolean(r.tenant_id),
    hasFile: Boolean(r.has_file),
    person: { id: r.user_id, fullName: r.full_name, role: r.role, employeeType: r.employee_type },
  }));
  const counts = Object.fromEntries(STATUSES.map((s) => [s, items.filter((i) => i.status === s).length]));
  if (STATUSES.includes(req.query.status)) items = items.filter((i) => i.status === req.query.status);
  items.sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.expiresOn || '9999').localeCompare(b.expiresOn || '9999') || a.person.fullName.localeCompare(b.person.fullName));
  res.json({ items, counts, windowDays: EXPIRING_DAYS, dueBy: addDays(today, EXPIRING_DAYS) });
});

export default router;
