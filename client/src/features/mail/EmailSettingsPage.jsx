// Settings › Email (CR-09): connect the mailbox your orders are sent from
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const NAMES = { gmail: 'Gmail', microsoft: 'Microsoft 365' };

// Leaving the app for the provider's own sign-in page. In an object so tests can replace it.
export const browser = { goTo: (url) => window.location.assign(url) };

export default function EmailSettingsPage() {
  const toast = useToast();
  const { data, error, reload } = useLoad(() => api('/api/v1/mail-connections'), []);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  if (error) return <div className="screen narrow"><ErrorBox title={error.message} /></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { connection, providers } = data;

  async function connect(provider) {
    setBusy(true);
    setMessage(null);
    try {
      browser.goTo((await api('/api/v1/mail-connections/start', { method: 'POST', body: { provider } })).url);
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }

  async function disconnect() {
    setBusy(true);
    setMessage(null);
    try {
      await api('/api/v1/mail-connections', { method: 'DELETE' });
      toast('Mailbox disconnected');
      setAsking(false);
      await reload();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  const buttons = (verb) => providers.map((p) => (
    <button key={p} type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => connect(p)}>{verb} {NAMES[p]}</button>
  ));

  return (
    <div className="screen narrow">
      <h1>Email account</h1>
      <p className="muted">Orders go to suppliers from your own email address, and their replies come back into the order.</p>
      <ErrorBox title={message} />

      {connection ? (
        <section className="card">
          <div className="screen__head">
            <h2 className="card__title">{NAMES[connection.provider]}</h2>
            <span className={`status-chip status-chip--${connection.status === 'active' ? 'active' : 'pending'}`}>
              {connection.status === 'active' ? 'Connected' : 'Sign in again'}
            </span>
          </div>
          <p><strong>{connection.email}</strong></p>
          {connection.status === 'expired' && (
            <>
              <p className="warn-text">Buildora has lost access to this mailbox. Connect it again to keep sending orders.</p>
              {buttons('Connect')}
            </>
          )}
          {asking ? (
            <>
              <p>Disconnect {connection.email}? You will not be able to send orders until you connect a mailbox again.</p>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Keep it</button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={disconnect}>Yes, disconnect</button>
              </div>
            </>
          ) : (
            <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Disconnect</button>
          )}
        </section>
      ) : (
        <section className="card">
          <h2 className="card__title">Connect your mailbox</h2>
          {providers.length === 0 ? <p className="muted">Email is not set up on this Buildora server yet.</p> : buttons('Connect')}
        </section>
      )}

      <section className="card">
        <h2 className="card__title">What Buildora does with it</h2>
        <ul className="plain-list">
          <li>Sends an order only when you press Send, and one reminder if you asked for it.</li>
          <li>Keeps only emails that belong to your Buildora orders.</li>
          <li>Never sees your email password. You sign in with your email provider.</li>
        </ul>
      </section>
    </div>
  );
}
