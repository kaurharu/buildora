// Clears the test data so the app can be used with real data. It cannot be undone, except from a database backup.
//   npm run data:preview   shows what would be deleted and what stays. Changes nothing.
//   npm run data:clear     shows the same, asks for the word DELETE, then deletes.
// Every business and all its records go. Platform Admin logins and the data that came with the app stay.
import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { TRADES } from './seeds/data.js';

const MIGRATIONS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

// Everything outside this list belongs to a business or to one of its people
export const KEEP_TABLES = [
  'schema_migrations', 'users', 'trade_categories', 'job_roles', 'invitation_templates', 'pdf_templates',
  'tax_scales', 'tax_settings', 'plans', 'help_manual',
];

// What the Platform Admin added to the lists of the app. It stays, unless "extras" is chosen.
const EXTRAS = [
  { table: 'plans', label: 'Plans', name: 'name', where: 'true' },
  { table: 'trade_categories', label: 'Trades', name: 'name', where: 'NOT (lower(name) = ANY ($1))', params: [TRADES.map((t) => t.toLowerCase())] },
  { table: 'pdf_templates', label: 'Brochure templates', name: "name || ' (' || kind || ')'", where: 'created_by IS NOT NULL' },
  { table: 'tax_settings', label: 'Tax rates', name: "key || ' ' || value || ' from ' || effective_from", where: 'created_by IS NOT NULL' },
];

const quote = (name) => `"${name.replace(/"/g, '""')}"`;
const count = async (db, table) => (await db.query(`SELECT count(*)::int AS n FROM ${quote(table)}`)).rows[0].n;
const names = async (db, sql, params) => (await db.query(sql, params)).rows.map((r) => r.name);

async function connect(connectionString) {
  const db = new pg.Client({ connectionString });
  await db.connect();
  return db;
}

async function makePlan(db) {
  const { rows: tableRows } = await db.query(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`);
  const tables = tableRows.map((r) => r.name);
  const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql'));
  const applied = tables.includes('schema_migrations') ? await names(db, 'SELECT name FROM schema_migrations') : [];
  if (files.some((f) => !applied.includes(f)) || applied.some((f) => !files.includes(f))) {
    throw new Error('This database and this code are not the same version. Nothing was changed. Run npm run db:migrate first.');
  }
  const admins = await names(db, 'SELECT email::text AS name FROM users WHERE is_platform_admin ORDER BY 1');
  if (!admins.length) throw new Error('This database has no Platform Admin. Nothing was changed.');

  const clearTables = tables.filter((t) => !KEEP_TABLES.includes(t));
  const counts = {};
  for (const table of clearTables) counts[table] = await count(db, table);

  const extras = [];
  for (const e of EXTRAS) {
    extras.push({ ...e, items: await names(db, `SELECT ${e.name} AS name FROM ${e.table} WHERE ${e.where} ORDER BY 1`, e.params) });
  }
  return {
    admins,
    clearTables,
    counts,
    extras,
    lists: {
      Businesses: await names(db, 'SELECT business_name AS name FROM tenants ORDER BY 1'),
      Users: await names(db, `
        SELECT u.email || ' (' || coalesce(nullif(concat_ws(', ',
            (SELECT string_agg(DISTINCT m.role, ', ') FROM memberships m WHERE m.user_id = u.id),
            CASE WHEN EXISTS (SELECT 1 FROM client_profiles c WHERE c.user_id = u.id) THEN 'client' END), ''), 'no role') || ')' AS name
          FROM users u WHERE NOT u.is_platform_admin ORDER BY 1`),
      Projects: await names(db, 'SELECT name FROM projects ORDER BY 1'),
      Clients: await names(db, 'SELECT full_name AS name FROM client_profiles ORDER BY 1'),
      'Cost codes': await names(db, "SELECT code || ' ' || name AS name FROM cost_codes ORDER BY 1"),
    },
    manual: (await names(db, 'SELECT file_name AS name FROM help_manual'))[0] ?? null,
    // Uploaded photos and documents, and the profile pictures of the people who go
    storagePaths: await names(db, `
      SELECT storage_path AS name FROM files
      UNION ALL SELECT 'avatars/' || id || '/' || avatar_id FROM users WHERE NOT is_platform_admin AND avatar_id IS NOT NULL`),
  };
}

export async function previewTestData(connectionString) {
  const db = await connect(connectionString);
  try {
    await db.query('BEGIN READ ONLY');
    return await makePlan(db);
  } finally {
    await db.end();
  }
}

// All or nothing: if any step fails, the database stays exactly as it was
export async function clearTestData(connectionString, { extras = false } = {}) {
  const db = await connect(connectionString);
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL lock_timeout = '30s'");
    const plan = await makePlan(db);
    const kept = KEEP_TABLES.filter((t) => t !== 'users');
    const before = {};
    for (const table of kept) before[table] = await count(db, table);

    // The audit log refuses to be emptied. That rule is lifted for this transaction only.
    await db.query('ALTER TABLE audit_log DISABLE TRIGGER audit_log_no_truncate');
    // One TRUNCATE without CASCADE: PostgreSQL stops if a table that stays still points at one that goes
    await db.query(`TRUNCATE ${plan.clearTables.map(quote).join(', ')} RESTART IDENTITY`);
    await db.query('ALTER TABLE audit_log ENABLE TRIGGER audit_log_no_truncate');

    if (extras) {
      for (const e of EXTRAS) before[e.table] -= (await db.query(`DELETE FROM ${e.table} WHERE ${e.where}`, e.params)).rowCount;
    }
    await db.query('DELETE FROM users WHERE NOT is_platform_admin');

    for (const table of plan.clearTables) {
      if (await count(db, table)) throw new Error(`${table} is not empty. Nothing was changed.`);
    }
    for (const table of kept) {
      if (await count(db, table) !== before[table]) throw new Error(`${table} changed by mistake. Nothing was changed.`);
    }
    if (await count(db, 'users') !== plan.admins.length) throw new Error('The Platform Admin logins changed. Nothing was changed.');
    await db.query('COMMIT');
    return plan;
  } catch (err) {
    await db.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}

// ---------- the command line ----------
function printList(label, items) {
  console.log(`\n  ${label}: ${items.length}`);
  items.slice(0, 40).forEach((item) => console.log(`    - ${item}`));
  if (items.length > 40) console.log(`    ... and ${items.length - 40} more`);
}

function printPlan(plan, connectionString) {
  const { hostname, pathname } = new URL(connectionString);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  // Never print the whole address: it holds the password
  console.log(`\nDatabase: ${local ? 'LOCAL, on this Mac' : `ONLINE, ${hostname}`} (${pathname.slice(1)})`);

  console.log('\nWILL BE DELETED');
  Object.entries(plan.lists).forEach(([label, items]) => printList(label, items));
  const shown = ['tenants', 'projects', 'client_profiles', 'cost_codes'];
  const other = Object.entries(plan.counts).filter(([table, n]) => n && !shown.includes(table));
  console.log('\n  Everything else in those businesses:');
  console.log(other.length ? other.map(([table, n]) => `    - ${table.replace(/_/g, ' ')}: ${n}`).join('\n') : '    - nothing');
  console.log(`\n  Uploaded files: ${plan.storagePaths.length}`);

  console.log('\nWILL STAY');
  console.log(`  Platform Admin login: ${plan.admins.join(', ')}`);
  console.log('  Built-in trades, stage templates, invitation texts, brochure templates and tax tables');
  console.log(`  Help manual (PDF): ${plan.manual ?? 'none uploaded'}`);
  const added = plan.extras.filter((e) => e.items.length);
  if (added.length) {
    console.log('\nADDED BY THE PLATFORM ADMIN (stays, unless you answer yes to the question)');
    added.forEach((e) => printList(e.label, e.items));
  }
  return added.length > 0;
}

async function removeFiles(paths) {
  if (!paths.length) return;
  try {
    const { storage } = await import('../lib/storage.js');
    for (let i = 0; i < paths.length; i += 100) await storage.remove(paths.slice(i, i + 100));
    console.log(`Asked storage to delete ${paths.length} uploaded files.`);
  } catch (err) {
    console.log(`The database is clear, but some uploaded files are still in storage: ${err.message}`);
    console.log('They no longer show in the app.');
  }
}

async function main() {
  const { env } = await import('../config/env.js');
  const hasExtras = printPlan(await previewTestData(env.databaseUrl), env.databaseUrl);
  if (!process.argv.includes('--delete')) {
    console.log('\nThis was only a preview. Nothing was changed.\n');
    return;
  }
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const extras = hasExtras && /^y(es)?$/i.test((await ask.question('\nAlso delete the items added by the Platform Admin? (yes/no) ')).trim());
    const word = (await ask.question(`\nThis cannot be undone. ${extras ? 'The added items go too. ' : ''}Type DELETE to go on, or press Enter to stop: `)).trim();
    if (word !== 'DELETE') {
      console.log('Stopped. Nothing was changed.');
      return;
    }
    const plan = await clearTestData(env.databaseUrl, { extras });
    console.log(`\nDone. The database is clear, and you can still sign in as ${plan.admins.join(', ')}.`);
    await removeFiles(plan.storagePaths);
  } finally {
    ask.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
