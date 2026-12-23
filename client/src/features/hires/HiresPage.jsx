// Hired equipment (G4): what is asked for, booked and returned
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import { periodText, statusOf } from './hireText.js';

const GROUPS = [['open', 'Open'], ['done', 'Finished']];

export default function HiresPage() {
  const [group, setGroup] = useState('open');
  const { data, error, loading } = useLoad(() => api(`/api/v1/hires?group=${group}`), [group]);
  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Hire</h1>
        <Link className="btn btn--primary" to="/hires/new">+ Hire equipment</Link>
      </div>
      <div className="filters" role="group" aria-label="Show">
        {GROUPS.map(([key, label]) => <button key={key} type="button" className={`filter${group === key ? ' is-active' : ''}`} aria-pressed={group === key} onClick={() => setGroup(key)}>{label}</button>)}
      </div>
      {error && <p className="field__error">{error.message}</p>}
      {loading && !data && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><strong>Nothing here</strong><p className="muted">Hire a machine you don&apos;t own, and see its cost on the project.</p></div>}
      <ul className="list">
        {data?.items.map((h) => {
          const [chip, text] = statusOf(h);
          return (
            <li key={h.id}>
              <Link to={`/hires/${h.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{h.machine}</strong>
                  <span className="muted">{h.supplierName} · {h.projectName}</span>
                  <span className="muted small">{periodText(h)}{h.total && ` · ${money(h.total)}`}</span>
                </div>
                <span className={`status-chip status-chip--${chip}`}>{text}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
