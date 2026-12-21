import { describe, it, expect, afterAll } from 'vitest';
import { pool, query } from '../src/db/pool.js';

afterAll(async () => {
  await pool.end();
});

const STAGE1_TABLES = [
  'users', 'tenants', 'trade_categories', 'tenant_trades', 'memberships', 'client_profiles',
  'projects', 'project_assignments', 'stages', 'jobs', 'invitation_templates',
];

describe('Database schema (migration 001)', () => {
  it('has every Stage 1 table', async () => {
    const { rows } = await query(
      `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`,
    );
    const names = rows.map((r) => r.table_name);
    for (const table of STAGE1_TABLES) expect(names).toContain(table);
  });

  it('rejects a project whose end date is before its start date', async () => {
    await expect(
      query(
        `INSERT INTO projects (tenant_id, name, start_date, target_end_date)
         VALUES (gen_random_uuid(), 'Bad dates', '2027-02-01', '2027-01-01')`,
      ),
    ).rejects.toThrow();
  });

  it('treats emails as case-insensitive and unique', async () => {
    await expect(
      query(
        `INSERT INTO users (email, password_hash, full_name) VALUES ('ADMIN@buildora.test', 'x', 'Copy')`,
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe('Seed data', () => {
  it('has the 10 starting trade categories', async () => {
    const { rows } = await query(`SELECT name FROM trade_categories WHERE sort_order <= 10 ORDER BY sort_order`);
    expect(rows.map((r) => r.name)).toEqual([
      'Builder', 'Carpenter', 'Concreter', 'Electrician', 'Painter',
      'Plasterer', 'Plumber', 'Roofer', 'Tiler', 'Landscaper',
    ]);
  });

  it('has an invitation template for every role', async () => {
    const { rows } = await query(`SELECT role_key FROM invitation_templates`);
    expect(rows).toHaveLength(6);
  });

  it('has exactly one Platform Admin, with a hashed password', async () => {
    const { rows } = await query(`SELECT email, password_hash FROM users WHERE is_platform_admin`);
    expect(rows).toHaveLength(1);
    expect(rows[0].password_hash).toMatch(/^\$2[aby]\$12\$/);
  });
});

describe('Platform Admin password reset script', () => {
  it('sets a new password that then signs in, and refuses a weak one', async () => {
    const { resetAdminPassword } = await import('../src/db/resetAdminPassword.js');
    const { TEST_ADMIN } = await import('./globalSetup.js');
    const { default: request } = await import('supertest');
    const { app } = await import('../src/app.js');
    const url = process.env.DATABASE_URL;

    await expect(resetAdminPassword(url, { email: TEST_ADMIN.email, password: 'short' })).rejects.toThrow(/at least 8/);
    await resetAdminPassword(url, { email: TEST_ADMIN.email, password: 'NewAdminPass9' });
    const ok = await request(app).post('/api/v1/auth/admin/login').send({ email: TEST_ADMIN.email, password: 'NewAdminPass9' });
    expect(ok.status).toBe(200);
    await resetAdminPassword(url, { email: TEST_ADMIN.email, password: TEST_ADMIN.password });
  });
});
