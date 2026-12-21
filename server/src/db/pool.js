// One shared PostgreSQL connection pool for the whole API.
import pg from 'pg';
import { env } from '../config/env.js';

// DATE columns come back as plain 'YYYY-MM-DD' text, so no time zone can shift them
pg.types.setTypeParser(1082, (value) => value);

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 10,
});

// Runs a parameterised query: query('SELECT * FROM projects WHERE id = $1', [id])
export function query(text, params) {
  return pool.query(text, params);
}

// Runs several queries as one all-or-nothing unit: fn receives a client with .query()
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
