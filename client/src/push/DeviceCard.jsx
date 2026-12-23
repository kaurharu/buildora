// Buildora on this device: install it like an app, and get messages when it is closed (3.20)
import { useState, useSyncExternalStore } from 'react';
import { useToast } from '../components/Toast.jsx';
import { install, installOffer, onInstallOffer } from './install.js';
import { isIphoneBrowser, isOn, isSupported, turnOff, turnOn } from './push.js';

export default function DeviceCard() {
  const toast = useToast();
  const offer = useSyncExternalStore(onInstallOffer, installOffer);
  const [on, setOn] = useState(isOn);
  const [busy, setBusy] = useState(false);

  async function change(action, next) {
    setBusy(true);
    try {
      await action();
      setOn(next);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (isIphoneBrowser()) {
    return (
      <section className="card">
        <h2 className="card__title">Get messages on this iPhone or iPad</h2>
        <p>First put Buildora on your Home Screen: tap <strong>Share</strong> in Safari, then <strong>Add to Home Screen</strong>. Open it from there, sign in, and come back to this page.</p>
      </section>
    );
  }
  if (!isSupported() && !offer) return null;
  return (
    <section className="card">
      <h2 className="card__title">Buildora on this device</h2>
      {offer && <button type="button" className="btn btn--secondary btn--block" onClick={install}>Install Buildora as an app</button>}
      {isSupported() && !on && (
        <>
          <p className="muted">Get these notifications as messages, also when Buildora is closed.</p>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => change(turnOn, true)}>{busy ? 'Turning on…' : 'Turn on messages'}</button>
        </>
      )}
      {isSupported() && on && (
        <>
          <p className="muted">Messages are on. They show only the title, because others can see your screen.</p>
          <button type="button" className="btn btn--link" disabled={busy} onClick={() => change(turnOff, false)}>Turn off messages</button>
        </>
      )}
    </section>
  );
}
