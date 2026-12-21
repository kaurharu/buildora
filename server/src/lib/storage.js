// File storage for photos, PDFs and documents (System Design section 8).
// Only the API talks to storage. The browser never sees the secret key; it gets
// short-lived signed URLs instead.
//
// Two drivers share the same functions:
//   supabase - real files in the private Supabase Storage bucket
//   memory   - files kept in a Map, used by tests and CI (no internet, no key)
import { createClient } from '@supabase/supabase-js';
import { env } from '../config/env.js';

export const SIGNED_URL_SECONDS = 600; // 10 minutes
export const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const ALLOWED_TYPES = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/heic': ['heic'],
  'application/pdf': ['pdf'],
};

// Builds tenants/{tenant_id}/{entity_type}/{entity_id}/{file_id}.{ext}
export function storagePath({ tenantId, entityType, entityId, fileId, ext }) {
  return `tenants/${tenantId}/${entityType}/${entityId}/${fileId}.${ext}`;
}

// ---------- memory driver ----------
const memoryFiles = new Map();
const memoryDriver = {
  async upload(path, body, contentType) {
    memoryFiles.set(path, { body: Buffer.from(body), contentType });
  },
  async signedUrl(path, seconds) {
    if (!memoryFiles.has(path)) throw new Error(`Storage: file not found: ${path}`);
    return `memory://${path}?expires=${seconds}`;
  },
  async remove(paths) {
    paths.forEach((p) => memoryFiles.delete(p));
  },
  async download(path) {
    const file = memoryFiles.get(path);
    if (!file) throw new Error(`Storage: file not found: ${path}`);
    return file.body;
  },
};

// ---------- supabase driver ----------
let supabase;
function bucket() {
  if (!env.supabaseUrl || !env.supabaseSecretKey) {
    throw new Error('Storage is not set up: add SUPABASE_URL and SUPABASE_SECRET_KEY to server/.env');
  }
  supabase ??= createClient(env.supabaseUrl, env.supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabase.storage.from(env.storageBucket);
}
function check(result, action) {
  if (result.error) throw new Error(`Storage ${action} failed: ${result.error.message}`);
  return result.data;
}
const supabaseDriver = {
  async upload(path, body, contentType) {
    check(await bucket().upload(path, body, { contentType, upsert: false }), 'upload');
  },
  async signedUrl(path, seconds) {
    return check(await bucket().createSignedUrl(path, seconds), 'signed URL').signedUrl;
  },
  async remove(paths) {
    check(await bucket().remove(paths), 'delete');
  },
  async download(path) {
    const blob = check(await bucket().download(path), 'download');
    return Buffer.from(await blob.arrayBuffer());
  },
};

function driver() {
  return env.storageDriver === 'memory' ? memoryDriver : supabaseDriver;
}

export const storage = {
  upload: (path, body, contentType) => driver().upload(path, body, contentType),
  signedUrl: (path, seconds = SIGNED_URL_SECONDS) => driver().signedUrl(path, seconds),
  remove: (paths) => driver().remove(Array.isArray(paths) ? paths : [paths]),
  download: (path) => driver().download(path),
};
