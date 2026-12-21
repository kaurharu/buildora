// Runs before each test file: point the API at the test database, never the dev one.
import 'dotenv/config';

process.env.NODE_ENV = 'test';
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
// A fixed secret for tests only (CI has no .env)
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-32-characters';
}
// Tests never upload to the real Supabase bucket
process.env.STORAGE_DRIVER = 'memory';
