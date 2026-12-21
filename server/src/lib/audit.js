// Writes one entry to the append-only audit log (SRS K3).
// Pass the same db client as the change itself (inside withTransaction), so the
// change and its log entry are saved together or not at all.
import { query as poolQuery } from '../db/pool.js';

// Never store secrets in the log
const HIDDEN_FIELDS = new Set(['password_hash', 'token_version', 'failed_logins', 'locked_until']);

export function cleanForAudit(row) {
  if (!row) return null;
  return Object.fromEntries(Object.entries(row).filter(([key]) => !HIDDEN_FIELDS.has(key)));
}

// Only the fields that changed, so the log stays small and easy to read
export function changedFields(before, after) {
  const b = {};
  const a = {};
  for (const key of Object.keys(after || {})) {
    if (HIDDEN_FIELDS.has(key) || key === 'updated_at') continue;
    if (JSON.stringify(before?.[key]) !== JSON.stringify(after[key])) {
      b[key] = before?.[key] ?? null;
      a[key] = after[key];
    }
  }
  return { before: b, after: a };
}

export async function recordAudit(db, { tenantId, actorUserId, action, entityType, entityId, summary, before, after }) {
  let beforeData = cleanForAudit(before);
  let afterData = cleanForAudit(after);
  if (action === 'update') ({ before: beforeData, after: afterData } = changedFields(before, after));
  const run = db ? db.query.bind(db) : poolQuery;
  await run(
    `INSERT INTO audit_log (tenant_id, actor_user_id, action, entity_type, entity_id, summary, before_data, after_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [tenantId ?? null, actorUserId ?? null, action, entityType, entityId, summary ?? null, beforeData, afterData],
  );
}
