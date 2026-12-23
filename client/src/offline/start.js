// Starts once with the app: keeps the app itself on the phone, sends what is waiting, and refreshes the copies.
import { api, tokenStore } from '../api/client.js';
import { may } from '../config/access.js';
import { onConnection, isOnline, setOnline } from './connection.js';
import { load, mine, sync } from './outbox.js';
import { owner } from './session.js';

const EVERY_MS = 30_000;
const REFRESH_MS = 30 * 60 * 1000;
let refreshed = { owner: null, at: 0 };

const hasWork = () => mine().some((i) => i.status === 'waiting');

// Workers and supervisors get fresh copies before they drive to a site without signal, not only of what they opened
async function refreshCopies() {
  const me = owner();
  if (!me || !tokenStore.get() || (refreshed.owner === me && Date.now() - refreshed.at < REFRESH_MS)) return;
  const user = JSON.parse(localStorage.getItem('buildora.user'));
  const { role, mustChangePassword } = user;
  if (mustChangePassword || !['employee', 'supervisor'].includes(role)) return;
  refreshed = { owner: me, at: Date.now() };
  try {
    await api('/api/v1/time-entries/mine');
    const { projects } = await api('/api/v1/dashboard');
    for (const p of projects.slice(0, 8)) await api(`/api/v1/projects/${p.id}`);
    if (role !== 'supervisor' || !may(user, 'orders')) return;
    const { items } = await api('/api/v1/orders?status=&q=&limit=50&offset=0');
    for (const o of items.filter((i) => !['draft', 'delivered'].includes(i.status)).slice(0, 10)) await api(`/api/v1/orders/${o.id}`);
  } catch {
    refreshed = { owner: null, at: 0 }; // next time
  }
}

async function tick() {
  if (document.visibilityState === 'hidden' || !tokenStore.get()) return;
  if (hasWork()) await sync();
  if (isOnline()) await refreshCopies();
}

export async function startOffline() {
  window.addEventListener('offline', () => setOnline(false));
  window.addEventListener('online', () => { setOnline(true); tick(); });
  document.addEventListener('visibilitychange', tick);
  onConnection(() => { if (isOnline()) tick(); });
  setInterval(tick, EVERY_MS);
  if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(() => {}); // not while developing: it would hide new code
  await load();
  await tick();
}
