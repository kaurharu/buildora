// Order list (2.16): newest first, by status, supplier or project
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { deliveryText, STATUS_CHIPS, STATUS_LABELS } from './orderText.js';

export default function OrdersPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const list = usePages(`/api/v1/orders?status=${status}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status !== '';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Orders</h1>
        <Link className="btn btn--primary" to="/orders/new">+ New order</Link>
      </div>
      <input className="search" type="search" aria-label="Search orders" placeholder="Search number, supplier or project" value={q} onChange={(e) => setQ(e.target.value)} />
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
          <strong>{filtered ? 'No orders found' : 'No orders yet'}</strong>
          {!filtered && <p className="muted">Choose a supplier and a project, then tick what you need.</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((o) => (
          <li key={o.id}>
            <Link to={`/orders/${o.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{o.number} · {o.supplierName}</strong>
                <span className="muted">{o.projectName}</span>
                <span className="muted small">{deliveryText(o)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'} · {money(o.total)}</span>
              </div>
              {o.problemCount > 0 && <span className="status-chip status-chip--pending">Problem</span>}
              {o.overdue && <span className="status-chip status-chip--pending">Overdue</span>}
              <span className={`status-chip status-chip--${STATUS_CHIPS[o.status]}`}>{STATUS_LABELS[o.status]}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
