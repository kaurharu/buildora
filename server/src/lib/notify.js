// Creates in-app notifications (6.4). Pass the same db client as the change that caused them,
// so a rolled-back change never leaves a notification behind.
import { query as poolQuery } from '../db/pool.js';
import { wakePush } from './push.js';

export async function notify(db, { tenantId, userIds, kind, title, body = null, link = null, exceptUserId = null }) {
  const ids = [...new Set(userIds)].filter((id) => id && id !== exceptUserId);
  if (!ids.length) return 0;
  const run = db ? db.query.bind(db) : poolQuery;
  // One INSERT for everyone: unnest turns the array of ids into rows
  const { rowCount } = await run(
    `INSERT INTO notifications (tenant_id, user_id, kind, title, body, link, push_due)
     SELECT $1, u, $3, $4, $5, $6, EXISTS (SELECT 1 FROM push_subscriptions s WHERE s.user_id = u AND s.tenant_id = $1) FROM unnest($2::uuid[]) AS u`,
    [tenantId, ids, kind, title, body, link],
  );
  wakePush();
  return rowCount;
}

// The active clients of a project, for "your builder shared a photo"
export async function projectClientIds(db, tenantId, projectId) {
  const run = db ? db.query.bind(db) : poolQuery;
  const { rows } = await run(
    `SELECT pa.user_id FROM project_assignments pa
       JOIN memberships m ON m.user_id = pa.user_id AND m.tenant_id = pa.tenant_id AND m.status = 'active'
      WHERE pa.tenant_id = $1 AND pa.project_id = $2 AND pa.role_on_project = 'client' AND pa.status = 'active'`,
    [tenantId, projectId],
  );
  return rows.map((r) => r.user_id);
}

// The owner and Office Admins, for things the office has to answer
export async function officeIds(db, tenantId) {
  const { rows } = await db.query(
    `SELECT user_id FROM memberships WHERE tenant_id = $1 AND role IN ('owner', 'office_admin') AND status = 'active'`, [tenantId]);
  return rows.map((r) => r.user_id);
}
