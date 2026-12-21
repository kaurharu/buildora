// Reads settings from environment variables (server/.env on your Mac, Render online).
import 'dotenv/config';

export const env = {
  port: Number(process.env.PORT) || 4000,
  databaseUrl: process.env.DATABASE_URL,
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};

if (!env.databaseUrl) {
  throw new Error('DATABASE_URL is not set. Copy server/.env.example to server/.env.');
}
