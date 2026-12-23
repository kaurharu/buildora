// Is Buildora reachable? The last request knows best: a phone can have Wi-Fi without internet.
let online = globalThis.navigator?.onLine !== false;
const listeners = new Set();

export const isOnline = () => online;
export function setOnline(value) {
  if (value === online) return;
  online = value;
  listeners.forEach((fn) => fn());
}
export function onConnection(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
