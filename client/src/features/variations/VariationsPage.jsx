// Variation register (1.13): the business sees every project, a client sees their own
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { STATUS_CHIPS, STATUS_LABELS, daysText, statusLabel } from './variationText.js';

export default function VariationsPage() {
  const isClient = useAuth().user.role === 'client';
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/variations?status=${status}`);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Variations</h1>
        <Link className="btn btn--primary" to="/variations/new">{isClient ? 'Ask for a change' : '+ New variation'}</Link>
      </div>
      <div className="filters" role="group" aria-label="Show">
        {['', ...Object.keys(STATUS_LABELS)].map((key) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {key ? statusLabel(key, isClient) : 'All'}
          </button>
        ))}
      </div>
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{status ? 'No variations found' : 'No variations yet'}</strong>
          {!status && <p className="muted">{isClient ? 'Want something different from the plan? Ask for a change and your builder will tell you the cost and extra days.' : 'A variation is a change to the agreed work. Clients can ask for one, or you can add one yourself.'}</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((v) => (
          <li key={v.id}>
            <Link to={`/variations/${v.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{v.number} · {v.title}</strong>
                <span className="muted">{v.projectName}</span>
                {v.pricedAt && <span className="muted small">{money(v.total)}{v.gstRate > 0 && ' incl. GST'} · {daysText(v.extraDays)}</span>}
              </div>
              <span className={`status-chip status-chip--${STATUS_CHIPS[v.status]}`}>{statusLabel(v.status, isClient)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
