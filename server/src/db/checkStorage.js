// Checks that the API can reach Supabase Storage: npm run storage:check
// 1. Uploads a tiny test file, reads it back, makes a signed URL, then deletes it.
// 2. Does the same through a one-time upload URL, the way the browser will upload photos.
import { randomUUID } from 'node:crypto';
import { env } from '../config/env.js';
import { storage } from '../lib/storage.js';

const text = `%PDF-1.4 Buildora storage check ${new Date().toISOString()}`;

try {
  const path = `healthchecks/${randomUUID()}.pdf`;
  await storage.upload(path, Buffer.from(text), 'application/pdf');
  const back = (await storage.download(path)).toString();
  if (back !== text) throw new Error('The file read back did not match what was uploaded.');
  await storage.signedUrl(path, 60);
  await storage.remove(path);
  console.log(`Storage OK: bucket "${env.storageBucket}" can upload, read, sign and delete.`);

  const direct = `healthchecks/${randomUUID()}.pdf`;
  const { url } = await storage.createUploadUrl(direct);
  const put = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: text });
  if (!put.ok) throw new Error(`Upload URL refused the file: ${put.status} ${await put.text()}`);
  const info = await storage.info(direct);
  if (!info || info.size !== Buffer.byteLength(text)) throw new Error(`Upload URL check: unexpected file info ${JSON.stringify(info)}`);
  await storage.remove(direct);
  if (await storage.info(direct)) throw new Error('The test file was not deleted.');
  console.log('Upload URLs OK: a file sent straight to storage arrived and was cleaned up.');
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
