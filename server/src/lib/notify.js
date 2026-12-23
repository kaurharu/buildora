// Creates in-app notifications (6.4). Pass the same db client as the change that caused them,
// so a rolled-back change never leaves a notification behind.
// forClient: the message is for the client portal. The same person can be on the team too, and must not mix the two.
import { query as poolQuery } from '../db/pool.js';
import { wakePush } from './push.js';

export async function notify(db, { tenantId, userIds, kind, title, body = null, link = null, exceptUserId = null, forClient = false }) {
  const ids = [...new Set(userIds)].filter((id) => id && id !== exceptUserId);
  if (!ids.length) return 0;
  const run = db ? db.query.bind(db) : poolQuery;
  // One INSERT for everyone: unnest turns the array of ids into rows
  const { rowCount } = await run(
    `INSERT INTO notifications (tenant_id, user_id, kind, title, body, link, for_client, push_due)
     SELECT $1, u, $3, $4, $5, $6, $7, EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u AND s.tenant_id = $1 AND s.for_client = $7) FROM unnest($2::uuid[]) AS u`,
    [tenantId, ids, kind, title, body, link, forClient],
  );
  wakePush();
  return rowCount;
}

// The active clients of a project, for "your builder shared a photo"
export async function projectClientIds(db, tenantId, projectId) {
  const run = db ? db.query.bind(db) : poolQuery;
  const { rows } = await run(
    `SELECT pa.user_id FROM project_assignments pa
       JOIN client_profiles m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active'
      WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.role_on_project = 'client' AND pa.status = 'active'`,
    [tenantId, projectId],
  );
  return rows.map((r) => r.user_id);
}

// The owners, and the Office Admins who may open one of these areas, for things the office has to answer
export async function officeIds(db, tenantId, ...areas) {
  const { rows } = await db.query(
    `SELECT user_id FROM memberships WHERE tenant_id = $1 AND status = 'active' AND (role = 'owner' OR (role = 'office_admin' AND permissions && $2::text[]))`, [tenantId, areas]);
  return rows.map((r) => r.user_id);
}
