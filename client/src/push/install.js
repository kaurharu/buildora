// Chrome and Edge offer to install the app with an event that comes once, early. We keep it for our own button.
let offer = null;
const listeners = new Set();
const set = (value) => {
  offer = value;
  listeners.forEach((fn) => fn());
};
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); set(event); });
  window.addEventListener('appinstalled', () => set(null));
}
export const installOffer = () => offer;
export function onInstallOffer(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export async function install() {
  const event = offer;
  set(null); // it works only once
  await event?.prompt();
}
