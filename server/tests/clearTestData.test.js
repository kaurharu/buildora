// Clearing the test data. It works on a database of its own, so the other tests keep theirs.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';
import { previewTestData, clearTestData } from '../src/db/clearTestData.js';

const NAME = 'buildora_clear_test';
const url = new URL(process.env.DATABASE_URL);
url.pathname = `/${NAME}`;
const target = url.toString();
let db;

async function onServer(sql) {
  const server = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await server.connect();
  await server.query(sql);
  await server.end();
}
const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const total = async (table) => (await one(`SELECT count(*)::int AS n FROM ${table}`)).n;

beforeAll(async () => {
  await onServer(`DROP DATABASE IF EXISTS ${NAME}`);
  await onServer(`CREATE DATABASE ${NAME}`);
  const log = () => {};
  await migrate(target, { log });
  await seed(target, { adminEmail: 'boss@buildora.test', adminPassword: 'AdminPass123', log });
  db = new pg.Client({ connectionString: target });
  await db.connect();

  const admin = (await one('SELECT id FROM users')).id;
  const tenant = (await one(`INSERT INTO tenants (business_name, created_by) VALUES ('Test test 1', $1) RETURNING id`, [admin])).id;
  const owner = (await one(`INSERT INTO users (email, password_hash, full_name, avatar_id) VALUES ('test1@buildora.test', 'x', 'Test One', gen_random_uuid()) RETURNING id`)).id;
  await db.query(`INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1, $2, 'owner')`, [owner, tenant]);
  // The Platform Admin is also a client here: the role goes, the login stays
  await db.query(`INSERT INTO client_profiles (tenant_id, user_id, full_name) VALUES ($1, $2, 'Boss as client')`, [tenant, admin]);
  const project = (await one(`INSERT INTO projects (tenant_id, name, start_date, target_end_date) VALUES ($1, 'Test house', '2027-01-11', '2027-11-30') RETURNING id`, [tenant])).id;
  await db.query(`INSERT INTO cost_codes (tenant_id, code, name) VALUES ($1, '03', 'Frame')`, [tenant]);
  await db.query(
    `INSERT INTO files (tenant_id, entity_type, entity_id, project_id, kind, storage_path, original_name, mime_type, size_bytes, uploaded_by)
     VALUES ($1, 'project', $2, $2, 'photo', 'tenants/a/photo.jpg', 'photo.jpg', 'image/jpeg', 10, $3)`, [tenant, project, owner]);
  await db.query(`INSERT INTO audit_log (tenant_id, actor_user_id, action, entity_type, entity_id) VALUES ($1, $2, 'create', 'project', $3)`, [tenant, owner, project]);
  await db.query(`INSERT INTO plans (name, month_price) VALUES ('Test plan', 10)`);
  await db.query(`INSERT INTO trade_categories (name, sort_order) VALUES ('Test trade', 99)`);
});

afterAll(async () => {
  await db?.end();
  await onServer(`DROP DATABASE IF EXISTS ${NAME}`);
});

describe('Clearing the test data', () => {
  it('the preview lists what goes and changes nothing', async () => {
    const plan = await previewTestData(target);
    expect(plan.admins).toEqual(['boss@buildora.test']);
    expect(plan.lists).toEqual({
      Businesses: ['Test test 1'],
      Users: ['test1@buildora.test (owner)'],
      Projects: ['Test house'],
      Clients: ['Boss as client'],
      'Cost codes': ['03 Frame'],
    });
    expect(plan.storagePaths).toHaveLength(2);
    expect(plan.extras.flatMap((e) => e.items)).toEqual(['Test plan', 'Test trade']);
    expect(await total('projects')).toBe(1);
  });

  it('leaves everything as it was when the database is not up to date', async () => {
    await db.query(`UPDATE schema_migrations SET name = 'x' || name WHERE name LIKE '074%'`);
    await expect(clearTestData(target)).rejects.toThrow('not the same version');
    await db.query(`UPDATE schema_migrations SET name = substr(name, 2) WHERE name LIKE 'x074%'`);
    expect(await total('tenants')).toBe(1);
  });

  it('clears the businesses and keeps the admin login and the built-in data', async () => {
    const login = await one('SELECT id, email, password_hash FROM users WHERE is_platform_admin');
    await clearTestData(target);
    for (const table of ['tenants', 'memberships', 'client_profiles', 'projects', 'cost_codes', 'files', 'audit_log']) {
      expect(await total(table), table).toBe(0);
    }
    expect((await db.query('SELECT id, email, password_hash FROM users')).rows).toEqual([login]);
    expect(await total('trade_categories')).toBe(33);
    expect(await total('plans')).toBe(1);
    expect(await total('invitation_templates')).toBe(6);
  });

  it('the audit log is protected again afterwards', async () => {
    await expect(db.query('TRUNCATE audit_log')).rejects.toThrow('append-only');
  });

  it('removes what the Platform Admin added only when asked', async () => {
    await clearTestData(target, { extras: true });
    expect(await total('plans')).toBe(0);
    expect(await total('trade_categories')).toBe(32);
    expect(await total('pdf_templates')).toBe(2);
  });
});
