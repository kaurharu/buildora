// Employee records and pay rates (3.1, 3.2, 3.3, F8): the people who work hours for the business.
// Logins and TFN or ABN are managed in modules/users. Nothing here is ever sent to the employee.
import { query, withTransaction } from '../../db/pool.js';
import { recordAudit } from '../../lib/audit.js';
import { todayLocal } from '../../lib/dates.js';
import { businessRule, errors } from '../../lib/errors.js';
import { checkJobRoles } from '../jobRoles/jobRoles.js';

const WORKER_ROLES = ['supervisor', 'employee'];

// A supervisor is always on payroll, so they count as TFN
const SELECT = `
  SELECT u.id, u.full_name AS "fullName", u.email, m.role, m.status, COALESCE(m.employee_type, 'tfn') AS "employeeType",
         r.job_title AS "jobTitle", COALESCE(r.job_roles, '{}') AS "jobRoles", r.started_on AS "startedOn", r.employment_basis AS "employmentBasis",
         r.tax_scale AS "taxScale", COALESCE(r.extra_tax, 0) AS "extraTax", r.super_fund AS "superFund",
         COALESCE(r.job_ready, false) AS "jobReady"
    FROM memberships m
    JOIN users u ON u.id = m.user_id
    LEFT JOIN employee_records r ON r.tenant_id = m.tenant_id AND r.user_id = m.user_id`;
const RATE = 'id, hourly_rate AS "hourlyRate", effective_from AS "effectiveFrom"';

const audit = (db, auth, entry) =>
  recordAudit(db, { tenantId: auth.tenantId, actorUserId: auth.userId, entityType: 'employee', ...entry });

export async function list(auth) {
  const { rows } = await query(
    `SELECT e.*, p.hourly_rate AS "hourlyRate"
       FROM (${SELECT} WHERE m.tenant_id = $1 AND m.role = ANY($2)) e
       LEFT JOIN LATERAL (
         SELECT hourly_rate FROM pay_rates WHERE tenant_id = $1 AND user_id = e.id AND effective_from <= $3
          ORDER BY effective_from DESC LIMIT 1
       ) p ON true
      ORDER BY e.status, e."fullName", e.id`,
    [auth.tenantId, WORKER_ROLES, todayLocal()],
  );
  return { items: rows };
}

async function findEmployee(db, auth, userId, lock = '') {
  const { rows } = await db.query(
    `${SELECT} WHERE m.tenant_id = $1 AND m.user_id = $2 AND m.role = ANY($3) ${lock}`,
    [auth.tenantId, userId, WORKER_ROLES],
  );
  if (!rows[0]) throw errors.notFound('Employee');
  return rows[0];
}
// Two people saving the same employee at once wait for each other
const lockEmployee = (db, auth, userId) => findEmployee(db, auth, userId, 'FOR UPDATE OF m');

export async function get(auth, userId) {
  const employee = await findEmployee({ query }, auth, userId);
  const { rows } = await query(
    `SELECT ${RATE} FROM pay_rates WHERE tenant_id = $1 AND user_id = $2 ORDER BY effective_from DESC`,
    [auth.tenantId, userId],
  );
  const today = todayLocal();
  const [current = null, ...earlier] = rows.filter((r) => r.effectiveFrom <= today);
  return { employee, rates: { current, earlier, upcoming: rows.filter((r) => r.effectiveFrom > today).reverse() } };
}

export async function saveRecord(auth, userId, input) {
  const chosen = input.jobRoles && (await checkJobRoles(input.jobRoles));
  await withTransaction(async (db) => {
    const before = await lockEmployee(db, auth, userId);
    // Full time, part time, casual and tax only mean something on payroll
    const after = before.employeeType === 'tfn' ? input : { ...input, employmentBasis: null, taxScale: null, extraTax: 0, superFund: null };
    const jobRoles = chosen ?? before.jobRoles;
    await db.query(
      `INSERT INTO employee_records (tenant_id, user_id, job_title, started_on, employment_basis, job_ready, tax_scale, extra_tax, super_fund, job_roles)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (tenant_id, user_id) DO UPDATE
         SET job_title = excluded.job_title, started_on = excluded.started_on,
             employment_basis = excluded.employment_basis, job_ready = excluded.job_ready,
             tax_scale = excluded.tax_scale, extra_tax = excluded.extra_tax, super_fund = excluded.super_fund, job_roles = excluded.job_roles`,
      [auth.tenantId, userId, after.jobTitle, after.startedOn, after.employmentBasis, after.jobReady, after.taxScale, after.extraTax, after.superFund, jobRoles],
    );
    await audit(db, auth, { action: 'update', entityId: userId, summary: `Changed the employee record of ${before.fullName}`,
      before: { ...before, jobRoles: before.jobRoles.join(', ') }, after: { ...after, jobRoles: jobRoles.join(', ') } });
  });
  return get(auth, userId);
}

// Saving a rate for a day that already has one corrects it. The activity log keeps both values.
export async function saveRate(auth, userId, { hourlyRate, effectiveFrom }) {
  await withTransaction(async (db) => {
    const { fullName } = await lockEmployee(db, auth, userId);
    const { rows: [old] } = await db.query(
      'SELECT hourly_rate FROM pay_rates WHERE tenant_id = $1 AND user_id = $2 AND effective_from = $3',
      [auth.tenantId, userId, effectiveFrom],
    );
    const { rows: [saved] } = await db.query(
      `INSERT INTO pay_rates (tenant_id, user_id, hourly_rate, effective_from, created_by) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, user_id, effective_from) DO UPDATE SET hourly_rate = excluded.hourly_rate
       RETURNING hourly_rate`,
      [auth.tenantId, userId, hourlyRate, effectiveFrom, auth.userId],
    );
    await audit(db, auth, {
      action: old ? 'update' : 'create', entityId: userId, before: old, after: saved,
      summary: `${old ? 'Corrected' : 'Added'} the pay rate of ${fullName}: $${saved.hourly_rate} from ${effectiveFrom}`,
    });
  });
  return get(auth, userId);
}

export async function removeRate(auth, userId, rateId) {
  await withTransaction(async (db) => {
    const { fullName } = await lockEmployee(db, auth, userId);
    const { rows: [rate] } = await db.query(
      `SELECT ${RATE} FROM pay_rates WHERE tenant_id = $1 AND user_id = $2 AND id = $3`, [auth.tenantId, userId, rateId]);
    if (!rate) throw errors.notFound('Pay rate');
    if (rate.effectiveFrom <= todayLocal()) {
      throw businessRule('ALREADY_IN_USE', 'This rate has already started, so it cannot be removed. Save a new rate instead.');
    }
    await db.query('DELETE FROM pay_rates WHERE id = $1', [rateId]);
    await audit(db, auth, { action: 'delete', entityId: userId, before: rate,
      summary: `Removed the planned pay rate of ${fullName} from ${rate.effectiveFrom}` });
  });
  return get(auth, userId);
}
