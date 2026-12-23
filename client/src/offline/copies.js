// The last answer of the screens a person needs on site, so they also open without internet.
import * as store from './store.js';
import { owner } from './session.js';

const KEPT = [
  /^\/api\/v1\/dashboard$/,
  /^\/api\/v1\/time-entries\/mine$/,
  /^\/api\/v1\/projects(\?|$)/,
  /^\/api\/v1\/projects\/[0-9a-f-]{36}$/,
  /^\/api\/v1\/orders(\?|$)/,
  /^\/api\/v1\/orders\/[0-9a-f-]{36}$/,
];
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
// Under which name an answer is kept. null: this one is not kept.
export const keyOf = (path) => (owner() !== null && KEPT.some((pattern) => pattern.test(path)) ? `${owner()}|${path}` : null);

// A copy is only a help: if the phone is full, the screen still works
export const save = (key, data) => store.put('copies', { id: key, data, savedAt: Date.now() }).catch(() => {});
export async function read(key) {
  const copy = await store.get('copies', key).catch(() => null);
  return copy && Date.now() - copy.savedAt < MAX_AGE_MS ? copy.data : null;
}
export const clear = () => store.clear('copies').catch(() => {});
