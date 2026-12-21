// One shared PostgreSQL connection pool for the whole API.
import pg from 'pg';
import { env } from '../config/env.js';

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  max: 10,
});

// Runs a parameterised query: query('SELECT * FROM projects WHERE id = $1', [id])
export function query(text, params) {
  return pool.query(text, params);
}
