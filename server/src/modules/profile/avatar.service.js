// The profile picture of a login: one per person, the same in every business and role.
// The path is made from the login and the picture's id, so nobody can point at somebody else's file.
import { randomUUID } from 'node:crypto';
import { query } from '../../db/pool.js';
import { businessRule, errors } from '../../lib/errors.js';
import { storage, MAX_FILE_BYTES } from '../../lib/storage.js';

export const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const pathOf = (userId, id) => `avatars/${userId}/${id}`;

async function clean(path) {
  try {
    await storage.remove(path);
  } catch (err) {
    console.error(`Old profile picture was not removed: ${err.message}`);
  }
}

// Without storage the app still works, just with the initials
export async function get({ userId }) {
  const { rows: [{ avatar_id: id }] } = await query('SELECT avatar_id FROM users WHERE id = $1', [userId]);
  if (!id) return { avatarId: null, url: null };
  try {
    return { avatarId: id, url: await storage.signedUrl(pathOf(userId, id)) };
  } catch (err) {
    console.error(`Profile picture: ${err.message}`);
    return { avatarId: id, url: null };
  }
}

export async function start({ userId }, { mimeType }) {
  const fileId = randomUUID();
  const upload = await storage.createUploadUrl(pathOf(userId, fileId));
  return { fileId, upload: { url: upload.url, contentType: mimeType } };
}

async function replace(auth, id) {
  const { rows: [{ old }] } = await query(
    `UPDATE users u SET avatar_id = $2 FROM (SELECT id, avatar_id FROM users WHERE id = $1 FOR UPDATE) before WHERE u.id = before.id RETURNING before.avatar_id AS old`, [auth.userId, id]);
  if (old && old !== id) await clean(pathOf(auth.userId, old));
  return get(auth);
}

export async function confirm(auth, fileId) {
  const path = pathOf(auth.userId, fileId);
  const stored = await storage.info(path);
  if (!stored) throw businessRule('UPLOAD_MISSING', 'The picture has not arrived yet. Please try the upload again.');
  if (stored.size > MAX_FILE_BYTES || !AVATAR_TYPES.includes(stored.contentType)) {
    await clean(path);
    throw errors.validation({ fileName: 'Choose a JPEG, PNG or WebP picture up to 10 MB.' });
  }
  return replace(auth, fileId);
}

export const remove = (auth) => replace(auth, null);
