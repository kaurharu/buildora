// Quote list (1.19): newest first, by status, number, name or client
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { STATUS_CHIPS, STATUS_LABELS } from './quoteText.js';

export default function QuotesPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/quotes?status=${status}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status !== '';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Quotes</h1>
        <Link className="btn btn--primary" to="/quotes/new">+ New quote</Link>
      </div>
      <input className="search" type="search" aria-label="Search quotes" placeholder="Search number, name or client" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters" role="group" aria-label="Show">
        {[['', 'All'], ...Object.entries(STATUS_LABELS)].map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
      </div>
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{filtered ? 'No quotes found' : 'No quotes yet'}</strong>
          {!filtered && <p className="muted">List the work with your costs, add a markup, and Buildora works out the price.</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((quote) => (
          <li key={quote.id}>
            <Link to={`/quotes/${quote.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{quote.number} · {quote.title}</strong>
                <span className="muted">{quote.clientName}</span>
                <span className="muted small">{money(quote.total)} {quote.gstRate > 0 ? 'incl. GST' : '(no GST)'} · valid until {formatDay(quote.validUntil)}</span>
              </div>
              <span className={`status-chip status-chip--${STATUS_CHIPS[quote.status]}`}>{STATUS_LABELS[quote.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
