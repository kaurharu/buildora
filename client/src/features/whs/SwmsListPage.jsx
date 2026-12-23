// SWMS (I1): the library for the office, and "read and sign" for workers and supervisors
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { usePages } from '../../hooks/usePages.js';
import { formatDay } from '../projects/labels.js';
import { chipOf, momentText } from './swmsText.js';

export default function SwmsListPage() {
  const { user } = useAuth();
  return ['owner', 'office_admin'].includes(user.role) ? <Library /> : <MySwms />;
}

function Library() {
  const [status, setStatus] = useState('active');
  const list = usePages(`/api/v1/swms?status=${status}`);
  return (
    <div className="screen narrow">
      <Link to="/whs" className="back-link">‹ WHS</Link>
      <h1>SWMS library</h1>
      <p className="muted">A SWMS (safe work method statement) says what can go wrong in a job and how to do it safely.</p>
      <div className="filters" role="group" aria-label="Show">
        {[['active', 'In use'], ['archived', 'Archived']].map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
        ))}
      </div>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{status === 'active' ? 'No SWMS yet. Write one for each dangerous job, for example Painting at heights.' : 'Nothing is archived.'}</p></div>}
      <ul className="list">
        {list.items?.map((s) => {
          const [chip, label] = chipOf(s.state);
          return (
            <li key={s.id}>
              <Link to={`/swms/${s.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{s.title}</strong>
                  <span className="muted">{s.trade}</span>
                  {s.number && <span className="muted small">Revision {s.number} · review by {formatDay(s.reviewOn)}{s.hasDraft && ' · new draft'}</span>}
                </div>
                {status === 'active' && <span className={`status-chip status-chip--${chip}`}>{label}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
      <Link className="btn btn--primary btn--block" to="/swms/new">+ New SWMS</Link>
    </div>
  );
}

function MySwms() {
  const { data, error } = useLoad(() => api('/api/v1/swms/mine'), []);
  return (
    <div className="screen narrow">
      <h1>SWMS</h1>
      <p className="muted">How to work safely on your projects. Read each one and sign it before you start.</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><p className="muted">There is nothing to sign for your projects.</p></div>}
      <ul className="list">
        {data?.items.map((s) => (
          <li key={s.id}>
            <Link to={`/swms/${s.id}`} className="list-card">
              <div className="list-card__main"><strong>{s.title}</strong><span className="muted">{s.trade}</span>{s.signedAt && <span className="muted small">{momentText(s.signedAt)}</span>}</div>
              <span className={`status-chip status-chip--${s.signedAt ? 'active' : 'pending'}`}>{s.signedAt ? 'Signed' : 'To sign'}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
