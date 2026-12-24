// The list of job roles, and saving the ones an employer chose for a person
import { z } from 'zod';
import { query } from '../../db/pool.js';
import { errors } from '../../lib/errors.js';

export const jobRolesField = z.array(z.string().max(80)).max(100).optional();

export async function listJobRoles() {
  const { rows } = await query('SELECT name, group_name AS "group" FROM job_roles ORDER BY sort_order');
  return rows;
}

// Each role once and in the order of the list. A name that is not on the list is refused.
export async function checkJobRoles(names) {
  if (!names.length) return [];
  const known = (await listJobRoles()).map((r) => r.name);
  if (names.some((n) => !known.includes(n))) throw errors.validation({ jobRoles: 'Choose job roles from the list' });
  return known.filter((n) => names.includes(n));
}

// For someone who just joined the team
export async function saveFirstJobRoles(db, tenantId, userId, jobRoles) {
  if (!jobRoles?.length) return;
  await db.query(
    `INSERT INTO employee_records (tenant_id, user_id, job_roles) VALUES ($1, $2, $3)
     ON CONFLICT (tenant_id, user_id) DO UPDATE SET job_roles = excluded.job_roles`, [tenantId, userId, jobRoles]);
}
