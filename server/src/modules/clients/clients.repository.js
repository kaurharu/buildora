// Clients of one tenant (FR-CLI-01, 02)
import { query } from '../../db/pool.js';

const SELECT = `
  SELECT u.id, cp.full_name, u.email, cp.phone, (u.must_change_password OR cp.link_code_hash IS NOT NULL) AS must_change_password, cp.status, cp.created_at,
         cp.postal_address, cp.notes,
         (SELECT count(*)::int FROM project_assignments pa
           WHERE pa.tenant_id = cp.tenant_id AND pa.user_id = u.id AND pa.role_on_project = 'client' AND pa.status = 'active') AS active_projects,
         COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'status', p.status, 'access', pa.status) ORDER BY p.created_at DESC)
                     FROM project_assignments pa JOIN projects p ON p.id = pa.project_id
                    WHERE pa.tenant_id = cp.tenant_id AND pa.user_id = u.id AND pa.role_on_project = 'client'), '[]') AS projects
    FROM client_profiles cp
    JOIN users u ON u.id = cp.user_id`;

export async function listClients(tenantId, { q }) {
  const params = [tenantId];
  let where = 'cp.tenant_id = $1';
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where += ` AND (lower(cp.full_name) LIKE $2 OR lower(u.email::text) LIKE $2)`;
  }
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY cp.full_name LIMIT 500`, params);
  return rows;
}

export async function findClient(tenantId, userId) {
  const { rows } = await query(`${SELECT} WHERE cp.tenant_id = $1 AND u.id = $2`, [tenantId, userId]);
  return rows[0] || null;
}

export async function updateClient(tenantId, userId, { fullName, phone, postalAddress, notes }) {
  await query(
    `UPDATE client_profiles
        SET full_name = COALESCE($3, full_name),
            phone = CASE WHEN $4::text IS NULL THEN phone ELSE NULLIF($4, '') END,
            postal_address = CASE WHEN $5::text IS NULL THEN postal_address ELSE NULLIF($5, '') END,
            notes = CASE WHEN $6::text IS NULL THEN notes ELSE NULLIF($6, '') END
      WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId, fullName ?? null, phone ?? null, postalAddress ?? null, notes ?? null],
  );
}
