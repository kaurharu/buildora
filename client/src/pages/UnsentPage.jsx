// What this person did without internet and is not at Buildora yet (K4)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useOnline, useOutbox } from '../offline/hooks.js';
import { isClock, remove, retry, sync } from '../offline/outbox.js';
import { formatDay } from '../features/projects/labels.js';
import { dayBox, timeText } from '../features/time/hours.js';

export default function UnsentPage() {
  const items = useOutbox();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null);

  async function run(action) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/" className="back-link">‹ Home</Link>
      <h1>Waiting to be sent</h1>
      {items.length === 0 && <div className="card empty"><strong>Everything is sent</strong></div>}
      {items.length > 0 && <p className="muted">These are saved only on this device. Buildora sends them when it is open and you have internet.</p>}
      <ul className="list">
        {items.map((i) => (
          <li key={i.id} className="card">
            <strong>{i.title}</strong>
            <p className="muted small">{formatDay(dayBox(new Date(i.madeAt)))}, {timeText(i.madeAt)}</p>
            {i.status === 'failed' && (
              <>
                <p className="field__error">{i.error}</p>
                {isClock(i) && <p>Tell the office your real times. They can add these hours for you.</p>}
              </>
            )}
            {asking === i.id ? (
              <div className="confirm">
                <p>Delete this? It is not saved anywhere else.</p>
                <div className="row">
                  <button type="button" className="btn btn--link" onClick={() => setAsking(null)}>Keep it</button>
                  <button type="button" className="btn btn--danger" disabled={busy} onClick={() => run(() => remove(i.id))}>Yes, delete</button>
                </div>
              </div>
            ) : (
              <div className="row">
                {i.status === 'failed' && <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => run(() => retry(i.id))}>Try again</button>}
                <button type="button" className="btn btn--link danger-link" onClick={() => setAsking(i.id)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {items.some((i) => i.status === 'waiting') && (
        <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => run(sync)}>{busy ? 'Sending…' : 'Send now'}</button>
      )}
      {!online && <p className="muted small">You have no internet right now.</p>}
    </div>
  );
}
