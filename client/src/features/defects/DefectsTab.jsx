// Defects tab of a project (H7): what has to be put right, by whom and until when
import { useState } from 'react';
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { usePages } from '../../hooks/usePages.js';
import { dueText, stateOf } from './defectText.js';

export default function DefectsTab({ project }) {
  const [group, setGroup] = useState('open');
  const list = usePages(`/api/v1/projects/${project.id}/defects?group=${group}`);
  return (
    <>
      <div className="filters" role="group" aria-label="Show">
        {[['open', 'Open'], ['closed', 'Closed']].map(([key, label]) => (
          <button key={key} type="button" className={`filter${group === key ? ' is-active' : ''}`} aria-pressed={group === key} onClick={() => setGroup(key)}>{label}</button>
        ))}
      </div>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{group === 'open' ? 'No open defects. Nice work.' : 'No closed defects yet.'}</p></div>}
      <ul className="list">
        {list.items?.map((d) => {
          const [chip, label] = stateOf(d);
          return (
            <li key={d.id}>
              <Link to={`/defects/${d.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{d.title}</strong>
                  <span>{d.subName ? `${d.subName}, ${d.trade}` : 'Own team'}</span>
                  <span className="muted small">{[d.place, dueText(d)].filter(Boolean).join(' · ')}</span>
                </div>
                <span className={`status-chip status-chip--${chip}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
      {project.status !== 'closed' && <Link className="btn btn--primary btn--block" to={`/projects/${project.id}/defects/new`}>+ Report a defect</Link>}
    </>
  );
}
