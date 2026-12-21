// Clients of one tenant (FR-CLI-01, 02)
import { query } from '../../db/pool.js';

const SELECT = `
  SELECT u.id, u.full_name, u.email, u.phone, u.must_change_password, m.status, m.created_at,
         cp.postal_address, cp.notes,
         (SELECT count(*)::int FROM project_assignments pa
           WHERE pa.tenant_id = m.tenant_id AND pa.user_id = u.id AND pa.role_on_project = 'client' AND pa.status = 'active') AS active_projects,
         COALESCE((SELECT json_agg(json_build_object('id', p.id, 'name', p.name, 'status', p.status, 'access', pa.status) ORDER BY p.created_at DESC)
                     FROM project_assignments pa JOIN projects p ON p.id = pa.project_id
                    WHERE pa.tenant_id = m.tenant_id AND pa.user_id = u.id AND pa.role_on_project = 'client'), '[]') AS projects
    FROM memberships m
    JOIN users u ON u.id = m.user_id
    LEFT JOIN client_profiles cp ON cp.tenant_id = m.tenant_id AND cp.user_id = u.id`;

export async function listClients(tenantId, { q }) {
  const params = [tenantId];
  let where = `m.tenant_id = $1 AND m.role = 'client'`;
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where += ` AND (lower(u.full_name) LIKE $2 OR lower(u.email::text) LIKE $2)`;
  }
  const { rows } = await query(`${SELECT} WHERE ${where} ORDER BY u.full_name LIMIT 500`, params);
  return rows;
}

export async function findClient(tenantId, userId) {
  const { rows } = await query(`${SELECT} WHERE m.tenant_id = $1 AND m.role = 'client' AND u.id = $2`, [tenantId, userId]);
  return rows[0] || null;
}

export async function updateClient(tenantId, userId, { fullName, phone, postalAddress, notes }) {
  await query(
    `UPDATE users SET full_name = COALESCE($2, full_name), phone = CASE WHEN $3::text IS NULL THEN phone ELSE NULLIF($3, '') END
      WHERE id = $1`,
    [userId, fullName ?? null, phone ?? null],
  );
  await query(
    `UPDATE client_profiles
        SET postal_address = CASE WHEN $3::text IS NULL THEN postal_address ELSE NULLIF($3, '') END,
            notes = CASE WHEN $4::text IS NULL THEN notes ELSE NULLIF($4, '') END
      WHERE tenant_id = $1 AND user_id = $2`,
    [tenantId, userId, postalAddress ?? null, notes ?? null],
  );
}
