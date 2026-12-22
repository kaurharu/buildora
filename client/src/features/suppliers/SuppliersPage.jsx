// Supplier list (A7, E2): search by name, contact or product
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';

const FILTERS = [['active', 'Active'], ['archived', 'Archived']];

export default function SuppliersPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const list = usePages(`/api/v1/suppliers?status=${status}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status === 'archived';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Suppliers</h1>
        <Link className="btn btn--primary" to="/suppliers/new">+ Add supplier</Link>
      </div>
      <input className="search" type="search" aria-label="Search suppliers" placeholder="Search name, contact or product" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters" role="group" aria-label="Show">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
      </div>

      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{filtered ? 'No suppliers found' : 'No suppliers yet'}</strong>
          {!filtered && <p className="muted">Add the shops and yards you buy from. Only your business can see this list.</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((s) => (
          <li key={s.id}>
            <Link to={`/suppliers/${s.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{s.businessName}</strong>
                <span className="muted">{[s.businessType, s.contactName].filter(Boolean).join(' · ') || s.email}</span>
                {s.products && <span className="muted small">{s.products}</span>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
