// One place for every call to the Buildora API (System Design 3.2, "API access").
import * as copies from '../offline/copies.js';
import { setOnline } from '../offline/connection.js';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
const TOKEN_KEY = 'buildora.token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// Error with the API's code, message and field messages
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields; // only when the API names fields, so screens can tell the two kinds of error apart
  }
}

// Screens subscribe to this to react to "session ended" (401) anywhere in the app
const listeners = new Set();
export function onSessionEnded(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = tokenStore.get();
  if (auth && token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    setOnline(false);
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach Buildora. Check your connection and try again.');
  }

  setOnline(true);

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const e = data.error || {};
    const err = new ApiError(res.status, e.code || 'ERROR', e.message || `Request failed (${res.status})`, e.fields);
    if (auth && res.status === 401 && token) listeners.forEach((fn) => fn(err));
    throw err;
  }
  return res;
}

// A few screens also open without internet, with the last answer we got (offline/copies.js)
export async function api(path, options = {}) {
  const copy = (options.method ?? 'GET') === 'GET' ? copies.keyOf(path) : null;
  let res;
  try {
    res = await request(path, options);
  } catch (err) {
    const saved = copy && err.code === 'NETWORK_ERROR' ? await copies.read(copy) : null;
    if (saved) return saved;
    throw err;
  }
  const data = res.status === 204 ? null : await res.json().catch(() => ({}));
  if (copy && copy === copies.keyOf(path)) copies.save(copy, data); // still the same person
  return data;
}

// Downloads a file the API makes. A plain link cannot carry the sign-in token, so we fetch it and hand it to the browser.
export async function downloadFile(path, fileName, options) {
  const blob = await (await request(path, options)).blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // after the browser has saved it
}

export const apiGet = (path) => api(path);
