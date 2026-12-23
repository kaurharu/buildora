// The outbox (K4): what a person did without internet waits here and is sent in the same order later.
// Every item has its own id. The API gets it too, so an item that arrives twice counts once.
import { api } from '../api/client.js';
import { confirmProjectUpload, startDocketUpload, startProjectUpload, sendToStorage } from '../api/upload.js';
import * as store from './store.js';
import { owner } from './session.js';

let items = []; // of everyone who used this device, oldest first
let loaded;
const listeners = new Set();
const sentListeners = new Set();
let snapshot = { owner: null, items: [] };

function changed() {
  const me = owner();
  snapshot = { owner: me, items: items.filter((i) => i.owner === me) };
  listeners.forEach((fn) => fn());
}
export const load = () => {
  loaded ??= store.all('outbox').then((rows) => {
    items = rows.sort((a, b) => a.madeAt - b.madeAt);
    changed();
  }).catch(() => {});
  return loaded;
};
export function mine() {
  if (snapshot.owner !== owner()) snapshot = { owner: owner(), items: items.filter((i) => i.owner === owner()) };
  return snapshot.items;
}
export function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
// fn gets the item that has just arrived, so an open screen can load the real answer
export function onSent(fn) {
  sentListeners.add(fn);
  return () => sentListeners.delete(fn);
}

// file is kept as plain bytes, because some browsers lose File objects they stored
export async function add({ id = crypto.randomUUID(), kind, title, data, file, fileId = null, madeAt = Date.now() }) {
  await load();
  const item = {
    id, owner: owner(), kind, title, data, madeAt, status: 'waiting', error: null, fileId,
    file: file ? { name: file.name, type: file.type, bytes: await file.arrayBuffer() } : null,
  };
  await store.put('outbox', item);
  items.push(item);
  globalThis.navigator?.storage?.persist?.(); // asks the browser not to clear this when space is short
  changed();
  return item;
}

export async function remove(id) {
  await store.remove('outbox', id);
  items = items.filter((i) => i.id !== id);
  changed();
}

async function change(id, values) {
  const item = { ...items.find((i) => i.id === id), ...values };
  await store.put('outbox', item);
  items = items.map((i) => (i.id === id ? item : i));
  changed();
  return item;
}

const secondsAgo = (item) => Math.max(0, Math.round((Date.now() - item.madeAt) / 1000));
const fileOf = (item) => new File([item.file.bytes], item.file.name, { type: item.file.type });

// Sends the photo and gives its id. The id is kept, so the next try does not upload it again.
async function upload(item, start) {
  const file = fileOf(item);
  const { fileId, url } = await start(file);
  await sendToStorage(url, file, file.name);
  await change(item.id, { fileId });
  return fileId;
}
// If the stored photo is not there after all, upload it once more
async function withPhoto(item, start, finish) {
  if (item.fileId) {
    try {
      return await finish(item.fileId);
    } catch (err) {
      if (err.code !== 'UPLOAD_MISSING') throw err;
    }
  }
  return finish(await upload(item, start));
}

const SEND = {
  'clock-in': (i) => api('/api/v1/time-entries/clock-in', { method: 'POST', body: { ...i.data, requestId: i.id, secondsAgo: secondsAgo(i) } }),
  'clock-out': (i) => api('/api/v1/time-entries/clock-out', { method: 'POST', body: { ...i.data, requestId: i.id, secondsAgo: secondsAgo(i) } }),
  photo: ({ data: { projectId, ...details }, ...i }) => withPhoto(i, (file) => startProjectUpload(projectId, file, details), confirmProjectUpload),
  delivery: (i) => {
    const { orderId, ...body } = i.data;
    const save = (docketFileId) => api(`/api/v1/orders/${orderId}/delivery`, { method: 'PUT', body: { ...body, docketFileId, requestId: i.id } });
    return i.file ? withPhoto(i, (file) => startDocketUpload(orderId, file), save) : save(body.docketFileId ?? null);
  },
};
export const isClock = (item) => item.kind.startsWith('clock');
const temporary = (err) => err.status >= 500 || err.status === 429 || err.code === 'UPLOAD_FAILED';

async function sendAll() {
  await load();
  const me = owner();
  const stuck = new Set(); // clocking out must not arrive before clocking in
  for (const { id } of items.filter((i) => i.owner === me && i.status === 'waiting')) {
    if (owner() !== me) return; // someone else signed in meanwhile
    const item = items.find((i) => i.id === id);
    const group = item && (isClock(item) ? 'clock' : item.id);
    if (!item || stuck.has(group)) continue;
    try {
      await SEND[item.kind](item);
      await remove(id);
      sentListeners.forEach((fn) => fn(item));
    } catch (err) {
      if (!err.status || err.status === 401) return; // no internet, or signed out: everything waits
      if (temporary(err)) stuck.add(group);
      else await change(id, { status: 'failed', error: err.fields ? Object.values(err.fields)[0] : err.message });
    }
  }
}

// One at a time, also when Buildora is open in two tabs
let running;
export function sync() {
  running ??= (async () => {
    const locks = globalThis.navigator?.locks;
    if (!locks) return sendAll();
    return locks.request('buildora-outbox', async () => {
      loaded = undefined; // the other tab may have sent some of them
      await sendAll();
    });
  })().finally(() => { running = undefined; });
  return running;
}

export async function retry(id) {
  await change(id, { status: 'waiting', error: null });
  return sync();
}

// For tests
export async function reset() {
  await store.clear('outbox');
  loaded = undefined;
  items = [];
  changed();
}
