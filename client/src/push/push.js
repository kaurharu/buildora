// Push messages of this browser (3.20). The service worker shows them, also when Buildora is closed.
import { api, tokenStore } from '../api/client.js';

const ON_KEY = 'buildora.push'; // the person turned it on here

const registration = async () => (await globalThis.navigator?.serviceWorker?.getRegistration?.()) ?? null;
export const isSupported = () => 'PushManager' in globalThis && 'Notification' in globalThis && 'serviceWorker' in navigator;
// An iPhone allows messages only after Buildora is on the Home Screen
export const isIphoneBrowser = () => /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
export const isOn = () => isSupported() && Notification.permission === 'granted' && localStorage.getItem(ON_KEY) === 'yes';

const bytes = (base64url) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

async function subscribe(hello) {
  const reg = await registration();
  if (!reg) throw new Error('Messages work on the Buildora website, not on this computer’s test version.');
  const { publicKey } = await api('/api/v1/push');
  if (!publicKey) throw new Error('Messages on your device are not set up yet.');
  const applicationServerKey = bytes(publicKey);
  let subscription = await reg.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  const { endpoint, keys } = subscription.toJSON();
  await api('/api/v1/push', { method: 'POST', body: { endpoint, keys, hello } });
}

// Call it from a tap: browsers only ask for permission then
export async function turnOn() {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Your browser does not allow messages from Buildora. You can change this in the settings of your browser or phone.');
  }
  await subscribe(true);
  localStorage.setItem(ON_KEY, 'yes');
}

// Also at every sign-out, so the next person on this device does not see messages meant for this one
export async function turnOff() {
  const on = localStorage.getItem(ON_KEY);
  localStorage.removeItem(ON_KEY);
  if (!on) return;
  const subscription = await (await registration())?.pushManager?.getSubscription();
  if (!subscription) return;
  if (tokenStore.get()) await api('/api/v1/push/off', { method: 'POST', body: { endpoint: subscription.endpoint } }).catch(() => {});
  await subscription.unsubscribe();
}

// At the start: the address can change, and so can the business the person works in
export const refresh = () => (isOn() ? subscribe(false).catch(() => {}) : Promise.resolve());
