// Adds starting data. Safe to run many times: existing rows are left alone.
// The Platform Admin's email and password come from environment variables, never from the repository.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { TRADES, INVITATION_BODY, INVITATION_TEMPLATES } from './seeds/data.js';

export async function seed(connectionString, { adminEmail, adminPassword, adminName = 'Platform Admin', log = console.log } = {}) {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');

    for (const [i, name] of TRADES.entries()) {
      await client.query(
        `INSERT INTO trade_categories (name, sort_order) VALUES ($1, $2)
         ON CONFLICT ((lower(name))) DO NOTHING`,
        [name, i + 1],
      );
    }

    for (const t of INVITATION_TEMPLATES) {
      await client.query(
        `INSERT INTO invitation_templates (role_key, role_name, intro_line, body) VALUES ($1, $2, $3, $4)
         ON CONFLICT (role_key) DO NOTHING`,
        [t.roleKey, t.roleName, t.introLine, t.body ?? INVITATION_BODY],
      );
    }

    if (adminEmail && adminPassword) {
      const hash = await bcrypt.hash(adminPassword, 12);
      const res = await client.query(
        `INSERT INTO users (email, password_hash, full_name, is_platform_admin, must_change_password)
         VALUES ($1, $2, $3, true, false)
         ON CONFLICT (email) DO NOTHING`,
        [adminEmail, hash, adminName],
      );
      log(res.rowCount ? `Created Platform Admin ${adminEmail}` : 'Platform Admin already exists');
    } else {
      log('PLATFORM_ADMIN_EMAIL or PLATFORM_ADMIN_PASSWORD not set: no Platform Admin created');
    }

    await client.query('COMMIT');
    log(`Seeded ${TRADES.length} trade categories and ${INVITATION_TEMPLATES.length} invitation templates`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

// Run from the command line: npm run db:seed
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env } = await import('../config/env.js');
  seed(env.databaseUrl, {
    adminEmail: process.env.PLATFORM_ADMIN_EMAIL,
    adminPassword: process.env.PLATFORM_ADMIN_PASSWORD,
  }).catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
