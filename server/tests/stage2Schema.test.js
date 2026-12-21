// Stage 2 tables: files and the append-only audit log (migration 003).
import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { pool, query } from '../src/db/pool.js';
import { recordAudit, changedFields } from '../src/lib/audit.js';

afterAll(async () => {
  await pool.end();
});

async function makeTenantAndUser() {
  const { rows: [user] } = await query(
    `INSERT INTO users (email, password_hash, full_name) VALUES ($1, 'x', 'Schema Tester') RETURNING id`,
    [`schema-${randomUUID()}@buildora.test`],
  );
  const { rows: [tenant] } = await query(
    `INSERT INTO tenants (business_name) VALUES ('Schema Test Builders') RETURNING id`,
  );
  return { userId: user.id, tenantId: tenant.id };
}

describe('files table (migration 003)', () => {
  it('stores a file record and refuses wrong types and sizes', async () => {
    const { userId, tenantId } = await makeTenantAndUser();
    const insert = (mime, size) => query(
      `INSERT INTO files (tenant_id, entity_type, entity_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
       VALUES ($1, 'user', $2, 'document', $3, 'licence.pdf', $4, $5, $2) RETURNING status, share_with_client`,
      [tenantId, userId, `tenants/${tenantId}/user/${userId}/${randomUUID()}.pdf`, mime, size],
    );
    const { rows: [file] } = await insert('application/pdf', 2048);
    expect(file).toEqual({ status: 'pending', share_with_client: false });
    await expect(insert('text/plain', 2048)).rejects.toThrow(/check constraint/);
    await expect(insert('application/pdf', 11 * 1024 * 1024)).rejects.toThrow(/check constraint/);
  });
});

describe('audit log (K3)', () => {
  it('records only the changed fields and hides secrets', async () => {
    const { before, after } = changedFields(
      { name: 'Old', suburb: 'Ipswich', password_hash: 'a' },
      { name: 'New', suburb: 'Ipswich', password_hash: 'b' },
    );
    expect(before).toEqual({ name: 'Old' });
    expect(after).toEqual({ name: 'New' });
  });

  it('keeps entries forever: update and delete are refused', async () => {
    const { userId, tenantId } = await makeTenantAndUser();
    const entityId = randomUUID();
    await recordAudit(null, {
      tenantId, actorUserId: userId, action: 'create', entityType: 'project', entityId,
      summary: 'Created project', after: { name: 'Lot 12' },
    });
    const { rows } = await query(`SELECT id, after_data FROM audit_log WHERE entity_id = $1`, [entityId]);
    expect(rows[0].after_data).toEqual({ name: 'Lot 12' });
    await expect(query(`UPDATE audit_log SET summary = 'x' WHERE id = $1`, [rows[0].id])).rejects.toThrow(/append-only/);
    await expect(query(`DELETE FROM audit_log WHERE id = $1`, [rows[0].id])).rejects.toThrow(/append-only/);
  });
});
