// Client list (FR-CLI-01, 02)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';

export const ACCESS_LABELS = { active: 'Portal active', archived: 'Archived', not_linked: 'No project yet' };

export default function ClientsPage() {
  const [q, setQ] = useState('');
  const { data, loading, error } = useLoad(() => api(`/api/v1/clients?q=${encodeURIComponent(q.trim())}`), [q]);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Clients</h1>
        <Link className="btn btn--primary" to="/clients/new">+ Add client</Link>
      </div>
      <input className="search" type="search" placeholder="Search name or email" aria-label="Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <p className="field__error">{error.message}</p>}
      {!loading && data?.items.length === 0 && (
        <div className="card empty"><strong>No clients yet</strong><p className="muted">Add a client, then link them to a project so they can follow its progress.</p></div>
      )}
      <ul className="list">
        {data?.items.map((c) => (
          <li key={c.id}>
            <Link to={`/clients/${c.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{c.fullName}</strong>
                <span className="muted">{c.email}{c.phone ? ` · ${c.phone}` : ''}</span>
                <span className="muted small">{c.projects.map((p) => p.name).join(', ') || 'Not linked to a project'}</span>
              </div>
              <span className={`status-chip status-chip--${c.portalAccess === 'active' ? 'active' : c.portalAccess === 'archived' ? 'archived' : 'pending'}`}>
                {ACCESS_LABELS[c.portalAccess]}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
