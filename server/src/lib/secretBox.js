// Locks a secret before it goes into the database (AES-256-GCM) and unlocks it again.
// "context" ties it to its owner: a locked value copied to another person's row will not open.
import crypto from 'node:crypto';
import { env } from '../config/env.js';

const VERSION = 'v1';

export const hasMailTokenKey = () => /^[0-9a-f]{64}$/i.test(env.mailTokenKey || '');

function key() {
  if (!hasMailTokenKey()) throw new Error('MAIL_TOKEN_KEY must be 64 characters, 0-9 and a-f (see server/.env.example)');
  return Buffer.from(env.mailTokenKey, 'hex');
}

export function seal(text, context) {
  const iv = crypto.randomBytes(12); // a new random start each time, so equal secrets look different
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv).setAAD(Buffer.from(context));
  const locked = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [VERSION, ...[iv, cipher.getAuthTag(), locked].map((b) => b.toString('base64url'))].join('.');
}

// Throws if the value was changed, the key is different or the context does not match
export function open(sealed, context) {
  const [version, iv, tag, locked] = sealed.split('.');
  if (version !== VERSION) throw new Error('Unknown secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'), { authTagLength: 16 })
    .setAAD(Buffer.from(context)).setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(locked, 'base64url')), decipher.final()]).toString('utf8');
}
