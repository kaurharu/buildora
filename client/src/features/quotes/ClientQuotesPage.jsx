// The client's quotes (B2): what was sent to them, newest first
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { clientStatus } from './quoteText.js';

export default function ClientQuotesPage() {
  const { data, error } = useLoad(() => api('/api/v1/client-quotes'), []);
  return (
    <div className="screen narrow">
      <h1>Quotes</h1>
      {!data && !error && <p className="muted">Loading…</p>}
      {error && <p className="field__error">{error.message}</p>}
      {data?.items.length === 0 && <div className="card empty"><strong>No quotes yet</strong><p className="muted">When your builder sends you a quote, it appears here.</p></div>}
      <ul className="list">
        {data?.items.map((q) => {
          const [chip, label] = clientStatus(q);
          return (
            <li key={q.id}>
              <Link to={`/quotes/${q.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{q.title}</strong>
                  <span className="muted">{money(q.total)} {q.gstRate > 0 ? 'incl. GST' : ''}</span>
                  <span className="muted small">{q.number} · valid until {formatDay(q.validUntil)}</span>
                </div>
                <span className={`status-chip status-chip--${chip}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
