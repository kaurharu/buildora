// Incidents (I3): the office sees all of them, a supervisor the ones of their own projects
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { usePages } from '../../hooks/usePages.js';
import { formatDay } from '../projects/labels.js';
import { severityChip, severityLabel } from './incidentText.js';

export default function IncidentsPage() {
  const isOffice = useAuth().user.role !== 'supervisor';
  const [status, setStatus] = useState('open');
  const list = usePages(`/api/v1/incidents?status=${status}`);
  return (
    <div className="screen narrow">
      {isOffice && <Link to="/whs" className="back-link">‹ WHS</Link>}
      <h1>Incidents</h1>
      <Link className="btn btn--primary btn--block" to="/incidents/new">+ Report an incident</Link>
      <div className="filters" role="group" aria-label="Show">
        {[['open', 'Open'], ['closed', 'Closed']].map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
        ))}
      </div>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{status === 'open' ? 'No open incidents. Report a near miss too: it helps before someone gets hurt.' : 'No closed incidents yet.'}</p></div>}
      <ul className="list">
        {list.items?.map((i) => (
          <li key={i.id}>
            <Link to={`/incidents/${i.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{i.title}</strong>
                <span className="muted">{i.projectName}</span>
                <span className="muted small">{formatDay(i.happenedOn)}{i.openActions > 0 && ` · ${i.openActions} ${i.openActions === 1 ? 'action' : 'actions'} to do`}</span>
              </div>
              <span className={`status-chip status-chip--${severityChip(i.severity)}`}>{severityLabel(i.severity)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
