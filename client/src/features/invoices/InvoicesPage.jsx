// Invoices (K1): the business sees all of them, a client sees the ones issued to them
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { STATUS_LABELS, dueText, invoiceState } from './invoiceText.js';

export default function InvoicesPage() {
  const isClient = useAuth().user.role === 'client';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/invoices?status=${status}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status !== '';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Invoices</h1>
        {!isClient && <Link className="btn btn--primary" to="/invoices/new">+ New invoice</Link>}
      </div>
      {!isClient && (
        <>
          <input className="search" type="search" aria-label="Search invoices" placeholder="Search number, project or client" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="filters" role="group" aria-label="Show">
            {[['', 'All'], ...Object.entries(STATUS_LABELS)].map(([key, label]) => (
              <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>{label}</button>
            ))}
          </div>
        </>
      )}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{filtered ? 'No invoices found' : 'No invoices yet'}</strong>
          {!filtered && <p className="muted">{isClient ? 'When your builder sends you an invoice, it appears here.' : 'Bill a client for part of the work, such as a deposit or a finished stage.'}</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((i) => {
          const [chip, label] = invoiceState(i, isClient);
          return (
            <li key={i.id}>
              <Link to={`/invoices/${i.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{[i.number, i.jobName].filter(Boolean).join(' · ')}</strong>
                  <span className="muted">{isClient ? i.seller.name : i.buyerName}</span>
                  <span className="muted small">{money(i.total)}{i.gstRate > 0 && ' incl. GST'} · {dueText(i)}</span>
                </div>
                <span className={`status-chip status-chip--${chip}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
