// Compliance tracker (1.18): every staff licence, ticket and business insurance in one list,
// expired and expiring (within 30 days) first, so nothing lapses before a site visit.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';

const FILTERS = [['', 'All'], ['expired', 'Expired'], ['expiring', 'Expiring soon'], ['valid', 'Valid'], ['no_expiry', 'No expiry']];
const CHIP = { expired: 'suspended', expiring: 'pending', valid: 'active', no_expiry: 'archived' };

function statusText(i) {
  if (i.status === 'expired') return `Expired ${-i.daysLeft} ${-i.daysLeft === 1 ? 'day' : 'days'} ago`;
  if (i.status === 'expiring') return i.daysLeft === 0 ? 'Expires today' : `Expires in ${i.daysLeft} ${i.daysLeft === 1 ? 'day' : 'days'}`;
  return i.status === 'valid' ? 'Valid' : 'No expiry';
}

export default function CompliancePage() {
  const [status, setStatus] = useState('');
  const { data, error, loading } = useLoad(() => api(`/api/v1/compliance${status ? `?status=${status}` : ''}`), [status]);
  const counts = data?.counts;
  const items = data?.items || [];

  return (
    <div className="screen">
      <div className="screen__head">
        <h1>Compliance</h1>
        <p className="muted">Licences, tickets and insurance of everyone in your business. Staff add theirs in My profile → Licences.</p>
      </div>

      {counts && (
        <div className="tiles">
          <button type="button" className="tile tile--red" onClick={() => setStatus('expired')}>
            <span className="tile__value">{counts.expired}</span><span className="tile__label">Expired</span>
          </button>
          <button type="button" className="tile tile--yellow" onClick={() => setStatus('expiring')}>
            <span className="tile__value">{counts.expiring}</span><span className="tile__label">Due in {data.windowDays} days</span>
          </button>
          <button type="button" className="tile tile--green" onClick={() => setStatus('valid')}>
            <span className="tile__value">{counts.valid + counts.no_expiry}</span><span className="tile__label">OK</span>
          </button>
        </div>
      )}

      <div className="filters" role="group" aria-label="Show">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
      </div>

      {loading && !data && <p className="muted">Loading…</p>}
      {error && <div className="card empty"><strong>{error.message}</strong></div>}
      {data && items.length === 0 && (
        <div className="card empty">
          <strong>{status ? 'Nothing in this list' : 'No licences added yet'}</strong>
          {!status && <p className="muted small">Ask your staff to add their White Card and licences in My profile.</p>}
        </div>
      )}

      <ul className="list">
        {items.map((i) => (
          <li key={i.id} className="list-card">
            <div className="list-card__main">
              <strong>{i.type}{i.forBusiness ? ' (business)' : ''}</strong>
              <span className="muted small">
                <Link to={`/users/${i.person.id}`}>{i.person.fullName}</Link>
                {i.number ? ` · ${i.number}` : ''}
                {i.expiresOn ? ` · Expiry ${new Date(`${i.expiresOn}T00:00:00`).toLocaleDateString('en-AU')}` : ''}
                {i.hasFile ? ' · File attached' : ' · No file'}
              </span>
              <span><span className={`status-chip status-chip--${CHIP[i.status]}`}>{statusText(i)}</span></span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
