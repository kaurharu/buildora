// Contractor (tenant) list with search and status filter (FR-PLT-03)
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import StatusChip from '../../components/StatusChip.jsx';
import { paymentText } from './planText.js';

const FILTERS = [
  ['', 'All'],
  ['active', 'Active'],
  ['suspended', 'Suspended'],
  ['pending', 'Pending'],
];

export const formatDate = (iso) => (iso ? new Date(iso).toLocaleDateString('en-AU') : '');

export default function TenantsPage() {
  const [q, setQ] = useState('');
  const [search] = useSearchParams();
  const [status, setStatus] = useState(() => (FILTERS.some(([s]) => s === search.get('status')) ? search.get('status') : ''));
  const { data, loading, error } = useLoad(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (status) params.set('status', status);
    return api(`/api/v1/admin/tenants?${params}`);
  }, [q, status]);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Tenants</h1>
        <Link className="btn btn--primary" to="/admin/tenants/new">+ Add contractor</Link>
      </div>

      <input
        className="search"
        type="search"
        placeholder="Search business name"
        aria-label="Search business name"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="filters" role="group" aria-label="Filter by status">
        {FILTERS.map(([value, label]) => (
          <button
            key={label}
            type="button"
            className={status === value ? 'filter is-active' : 'filter'}
            aria-pressed={status === value}
            onClick={() => setStatus(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="field__error">{error.message}</p>}
      {!loading && data?.items.length === 0 && (
        <div className="card empty">
          <strong>No contractors found</strong>
          <p className="muted">Add your first contractor to give them a Buildora workspace.</p>
        </div>
      )}
      <ul className="list">
        {data?.items.map((t) => (
          <li key={t.id}>
            <Link to={`/admin/tenants/${t.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{t.businessName}</strong>
                <span className="muted">
                  {t.owner?.fullName} · {t.owner?.email}
                </span>
                {t.plan && <span className={t.plan.payment === 'overdue' ? 'small warn-text' : 'small'}>{t.plan.name} · {paymentText(t.plan)}</span>}
                {t.status === 'pending' && t.invitedBy && <span className="small">Invited by {t.invitedBy.businessName}</span>}
                <span className="muted small">
                  {t.trades.map((tr) => tr.name).join(', ')} · {t.userCount} {t.userCount === 1 ? 'user' : 'users'} · added {formatDate(t.createdAt)}
                </span>
              </div>
              <StatusChip status={t.status} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
