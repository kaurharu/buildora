// Deliveries (supervisor menu): what should arrive, soonest first, and what has arrived
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { dayText, deliveryText } from './orderText.js';

export default function DeliveriesPage() {
  const [received, setReceived] = useState(false);
  const { data, error } = useLoad(() => api(`/api/v1/orders?${received ? 'status=delivered' : 'expected=1'}`), [received]);
  return (
    <div className="screen">
      <h1>Deliveries</h1>
      <div className="filters" role="group" aria-label="Show">
        {[[false, 'Expected'], [true, 'Received']].map(([key, label]) => (
          <button key={label} type="button" className={`filter${received === key ? ' is-active' : ''}`} aria-pressed={received === key} onClick={() => setReceived(key)}>{label}</button>
        ))}
      </div>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><strong>{received ? 'Nothing received yet' : 'No deliveries expected'}</strong></div>}
      <ul className="list">
        {data?.items.map((o) => (
          <li key={o.id}>
            <Link to={`/orders/${o.id}${o.status === 'delivered' ? '' : '/delivery'}`} className="list-card">
              <div className="list-card__main">
                <strong>{o.supplierName}</strong>
                <span className="muted">{o.projectName} · {o.number}</span>
                <span className="muted small">{o.status === 'delivered' ? `Received ${dayText(o.deliveredOn)}` : deliveryText(o)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}</span>
              </div>
              {o.overdue && <span className="status-chip status-chip--pending">Overdue</span>}
              {o.problemCount > 0 && <span className="status-chip status-chip--pending">Problem</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
