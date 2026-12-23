// Reads settings from environment variables (server/.env on your Mac, Render online).
import 'dotenv/config';

// A value pasted into a settings page often brings a space, a new line or quotes with it
const pasted = (value) => (value || '').trim().replace(/^(["'])(.*)\1$/, '$2');

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  // "Today" for project health is the date in this time zone
  timeZone: process.env.APP_TIME_ZONE || 'Australia/Brisbane',
  // File storage (Stage 2). "supabase" online and on your Mac, "memory" in tests and CI
  storageDriver: process.env.STORAGE_DRIVER || 'supabase',
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseSecretKey: process.env.SUPABASE_SECRET_KEY,
  storageBucket: process.env.STORAGE_BUCKET || 'buildora-files',
  // Mailboxes (Stage 3). Without them the app still runs; the Connect button is just not offered
  googleClientId: pasted(process.env.GOOGLE_CLIENT_ID),
  googleClientSecret: pasted(process.env.GOOGLE_CLIENT_SECRET),
  microsoftClientId: pasted(process.env.MICROSOFT_CLIENT_ID),
  microsoftClientSecret: pasted(process.env.MICROSOFT_CLIENT_SECRET),
  mailTokenKey: pasted(process.env.MAIL_TOKEN_KEY),
  // Address suggestions: any Photon server. The public one needs no key
  addressSearchUrl: pasted(process.env.ADDRESS_SEARCH_URL) || 'https://photon.komoot.io/api/',
  // Push messages (Stage 7). Without them the app still runs, and nobody can turn messages on
  pushPublicKey: pasted(process.env.PUSH_PUBLIC_KEY),
  pushPrivateKey: pasted(process.env.PUSH_PRIVATE_KEY),
};

if (!env.databaseUrl) {
  throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env.');
}
if (!env.jwtSecret || env.jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be set and at least 32 characters long (see server/.env.example).');
}
