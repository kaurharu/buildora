// Sets a new password for the Platform Admin (for example after it was forgotten).
// Run from the command line only: npm run admin:reset-password
// The email comes from PLATFORM_ADMIN_EMAIL and the new password from PLATFORM_ADMIN_PASSWORD.
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { meetsPasswordRules, PASSWORD_RULE_MESSAGE } from '../lib/password.js';

export async function resetAdminPassword(connectionString, { email, password }) {
  if (!email || !password) throw new Error('Set PLATFORM_ADMIN_EMAIL and PLATFORM_ADMIN_PASSWORD first.');
  if (!meetsPasswordRules(password)) throw new Error(PASSWORD_RULE_MESSAGE);
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const hash = await bcrypt.hash(password, 12);
    // Also unlocks the account and signs out every old session (token_version + 1)
    const res = await client.query(
      `UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, token_version = token_version + 1
        WHERE email = $1 AND is_platform_admin = true`,
      [email, hash],
    );
    if (!res.rowCount) throw new Error(`No Platform Admin with the email ${email}. Run npm run db:seed to create one.`);
    return email;
  } finally {
    await client.end();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { env } = await import('../config/env.js');
  resetAdminPassword(env.databaseUrl, { email: process.env.PLATFORM_ADMIN_EMAIL, password: process.env.PLATFORM_ADMIN_PASSWORD })
    .then((email) => console.log(`New password saved for Platform Admin ${email}`))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
}
