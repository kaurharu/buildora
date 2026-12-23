// Help: the user manual. The Platform Admin uploads it here, everybody else opens it.
import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { uploadManual } from '../../api/upload.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';

const LINK_MS = 9 * 60 * 1000; // the link to the file works for 10 minutes
const day = (iso) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });

function ManageManual({ manual, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  async function run(action, message) {
    setBusy(true);
    try {
      onChange(await action());
      toast(message);
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }
  function choose(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) run(() => uploadManual(file), 'Manual saved');
  }
  return (
    <section className="card">
      <h2 className="card__title">{manual ? 'Replace the manual' : 'Upload the manual'}</h2>
      <p className="muted">One PDF, up to 10 MB. Everybody who signs in can open it.</p>
      <label className={`btn btn--secondary file-button${busy ? ' is-busy' : ''}`}>
        {busy ? 'Saving…' : 'Choose a PDF'}
        <input type="file" className="visually-hidden" accept="application/pdf" disabled={busy} onChange={choose} />
      </label>
      {manual && (
        <button type="button" className="btn btn--link danger-link" disabled={busy} onBlur={() => setAsking(false)}
          onClick={() => (asking ? run(() => api('/api/v1/help/manual', { method: 'DELETE' }), 'Manual removed') : setAsking(true))}>
          {asking ? 'Yes, remove it' : 'Remove the manual'}
        </button>
      )}
    </section>
  );
}

export default function HelpPage() {
  const { user } = useAuth();
  const { data, error, reload, setData } = useLoad(() => api('/api/v1/help/manual'), []);
  useEffect(() => {
    const timer = setInterval(reload, LINK_MS);
    return () => clearInterval(timer);
  }, [reload]);
  const manual = data?.manual;
  return (
    <div className="screen narrow">
      <h1>Help</h1>
      {error && <p className="field__error">{error.message}</p>}
      {data && (
        <section className="card">
          <h2 className="card__title">User manual</h2>
          {!manual && <p className="muted">The manual is coming soon.</p>}
          {manual && <p className="muted">How to use Buildora, step by step. Last updated {day(manual.uploadedAt)}.</p>}
          {manual?.url && <a className="btn btn--primary" href={manual.url} target="_blank" rel="noreferrer">Open the manual</a>}
          {manual && !manual.url && <p className="field__error">The manual cannot be opened right now. Please try again later.</p>}
        </section>
      )}
      {data && user.role === 'platform_admin' && <ManageManual manual={manual} onChange={setData} />}
      {user.role !== 'platform_admin' && <p className="muted">Still stuck? {user.role === 'client' ? 'Ask your builder.' : user.role === 'owner' ? 'Contact Buildora.' : 'Ask your employer.'}</p>}
    </div>
  );
}
