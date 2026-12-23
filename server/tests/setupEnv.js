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
// Made-up mailbox keys: tests never talk to the real Google or Microsoft
process.env.APP_URL = 'http://localhost:5173';
process.env.GOOGLE_CLIENT_ID = 'test-google-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-google-secret';
process.env.MICROSOFT_CLIENT_ID = '';
process.env.MICROSOFT_CLIENT_SECRET = '';
process.env.MAIL_TOKEN_KEY = 'ab'.repeat(32);
// A fresh key pair for push messages: tests never talk to Google or Apple
const { generateVAPIDKeys } = await import('web-push');
const pair = generateVAPIDKeys();
process.env.PUSH_PUBLIC_KEY = pair.publicKey;
process.env.PUSH_PRIVATE_KEY = pair.privateKey;
