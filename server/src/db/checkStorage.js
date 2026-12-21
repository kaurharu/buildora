// Checks that the API can reach Supabase Storage: npm run storage:check
// Uploads a tiny test file, reads it back, makes a signed URL, then deletes it.
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { storage } from '../lib/storage.js';

const path = `healthchecks/${randomUUID()}.pdf`;
const text = `%PDF-1.4 Buildora storage check ${new Date().toISOString()}`;

try {
  await storage.upload(path, Buffer.from(text), 'application/pdf');
  const back = (await storage.download(path)).toString();
  if (back !== text) throw new Error('The file read back did not match what was uploaded.');
  const url = await storage.signedUrl(path, 60);
  await storage.remove(path);
  console.log(`Storage OK: bucket "${env.storageBucket}" can upload, read, sign and delete.`);
  console.log(`Signed URLs look like: ${url.split('?')[0].slice(0, 60)}...`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
