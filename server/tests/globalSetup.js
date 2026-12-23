// Runs once before all tests: makes sure the test database exists, is migrated and seeded.
import 'dotenv/config';
import pg from 'pg';
import { migrate } from '../src/db/migrate.js';
import { seed } from '../src/db/seed.js';

export const TEST_ADMIN = { email: 'admin@buildora.test', password: 'AdminPass123' };

async function ensureDatabase(url) {
  const dbName = new URL(url).pathname.slice(1);
  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (!rowCount) await client.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
  await client.end();
}

// A test that stopped halfway can leave an extra Platform Admin behind in this database
async function removeOtherAdmins(url) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('UPDATE users SET is_platform_admin = false WHERE is_platform_admin AND email <> $1', [TEST_ADMIN.email]);
  await client.end();
}

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!url) throw new Error('Set TEST_DATABASE_URL (or DATABASE_URL in CI) before running tests');
  const quiet = () => {};
  await ensureDatabase(url);
  await migrate(url, { log: quiet });
  await seed(url, { adminEmail: TEST_ADMIN.email, adminPassword: TEST_ADMIN.password, log: quiet });
  await removeOtherAdmins(url);
}
