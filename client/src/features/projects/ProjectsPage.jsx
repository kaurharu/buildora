// Project register (FR-PRJ-04): search, filter by status, health at a glance
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import HealthBar, { Forecast } from './HealthBar.jsx';
import { STATUS_LABELS, formatDay } from './labels.js';

const FILTERS = [['', 'All'], ['in_progress', 'In progress'], ['planned', 'Planned'], ['completed', 'Completed'], ['closed', 'Closed']];

export function ProjectCard({ p, extra, tab }) {
  return (
    <Link to={`/projects/${p.id}${tab ? `?tab=${tab}` : ''}`} className="list-card project-card">
      <div className="list-card__main">
        <div className="project-card__head">
          <strong>{p.name}</strong>
          <span className="muted small">{STATUS_LABELS[p.status]}</span>
        </div>
        <span className="muted small">
          {[p.suburb, `Due ${formatDay(p.targetEndDate)}`, p.supervisorNames && `Supervisor: ${p.supervisorNames}`].filter(Boolean).join(' · ')}
        </span>
        <HealthBar progressPct={p.progressPct} health={p.health} />
        <Forecast forecast={p.forecast} />
        {extra}
      </div>
    </Link>
  );
}

export default function ProjectsPage() {
  const { user } = useAuth();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const { data, loading, error } = useLoad(
    () => api(`/api/v1/projects?q=${encodeURIComponent(q.trim())}${status ? `&status=${status}` : ''}`),
    [q, status],
  );
  const canCreate = ['owner', 'office_admin'].includes(user.role);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Projects</h1>
        <div className="quick-actions quick-actions--tight">
          <Link className="btn btn--secondary" to="/projects/map">Map</Link>
          {canCreate && <Link className="btn btn--primary" to="/projects/new">+ New project</Link>}
        </div>
      </div>
      <input className="search" type="search" placeholder="Search name or suburb" aria-label="Search name or suburb" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="chips-select" role="group" aria-label="Filter by status">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" className={`chip-toggle${status === value ? ' is-on' : ''}`} aria-pressed={status === value} onClick={() => setStatus(value)}>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="field__error">{error.message}</p>}
      {!loading && data?.items.length === 0 && (
        <div className="card empty">
          <strong>{q || status ? 'No projects match' : 'No projects yet'}</strong>
          {canCreate && !q && !status && <p className="muted">Create your first project, then add its stages and jobs.</p>}
        </div>
      )}
      <ul className="list">
        {data?.items.map((p) => (
          <li key={p.id}><ProjectCard p={p} /></li>
        ))}
      </ul>
    </div>
  );
}
