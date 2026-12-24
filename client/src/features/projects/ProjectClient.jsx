// The client of a project that exists already (FR-CLI-02): see, add or remove, on the Details tab
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { mayOpen } from '../../config/access.js';

export default function ProjectClient({ data, onChange }) {
  const toast = useToast();
  const { user } = useAuth();
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const clients = useLoad(() => api('/api/v1/clients'), []);

  const url = `/api/v1/projects/${data.project.id}/assignments`;
  const linked = data.team.filter((m) => m.roleOnProject === 'client');
  const choices = (clients.data?.items || []).filter((c) => c.status === 'active' && !linked.some((m) => m.id === c.id));

  async function change(path, options, message) {
    setBusy(true);
    try {
      onChange(await api(path, options));
      setPick('');
      toast(message);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  function add(e) {
    e.preventDefault();
    if (pick) change(url, { method: 'POST', body: { userId: pick, asClient: true } }, 'Client added to this project');
  }

  return (
    <form className="card" onSubmit={add}>
      <h2 className="card__title">Client</h2>
      {linked.length === 0 && <p className="muted">No client yet.</p>}
      <ul className="list">
        {linked.map((m) => (
          <li key={m.id} className="list-card">
            <div className="list-card__main">
              <strong>{m.fullName}</strong>
              <span className="muted small">{[m.email, m.phone].filter(Boolean).join(' · ')}</span>
            </div>
            <button type="button" className="btn btn--link danger-link" disabled={busy} aria-label={`Take client ${m.fullName} off this project`}
              onClick={() => change(`${url}/${m.id}?asClient=true`, { method: 'DELETE' }, 'Client removed from this project')}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      {clients.error && <p className="field__error">{clients.error.message}</p>}
      {choices.length > 0 && (
        <div className="inline-form">
          <select className="select" aria-label="Client to add" value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Choose a client…</option>
            {choices.map((c) => <option key={c.id} value={c.id}>{c.fullName}</option>)}
          </select>
          <button className="btn btn--secondary" type="submit" disabled={!pick || busy}>Add client</button>
        </div>
      )}
      <p className="muted small">
        The client can sign in and follow this project's progress.
        {mayOpen(user, '/clients/new') && <> Not in the list? <Link to="/clients/new">Create a new client</Link> first.</>}
      </p>
    </form>
  );
}
