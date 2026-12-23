// The contractors this business works with. Expired ones are kept apart, not deleted (CT-09).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { profileLine } from './profileText.js';

const FILTERS = [['active', 'Active'], ['expired', 'Expired']];

export default function MySubcontractors({ onFind }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const list = usePages(`/api/v1/subcontractors?status=${status}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status === 'expired';

  return (
    <>
      {list.page?.mayInvite && <Link className="btn btn--secondary" to="/subcontractors/invite">+ Invite a business</Link>}
      <input className="search" type="search" aria-label="Search my subcontractors" placeholder="Search name, trade or suburb" value={q} onChange={(e) => setQ(e.target.value)} />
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
          <strong>{filtered ? 'No subcontractors found' : 'No subcontractors yet'}</strong>
          {!filtered && (
            <>
              <p className="muted">Find a painter, a plumber or any other contractor on Buildora and add them here.</p>
              <button type="button" className="btn btn--primary" onClick={onFind}>Find contractors</button>
            </>
          )}
        </div>
      )}
      <ul className="list">
        {list.items?.map((s) => (
          <li key={s.id}>
            <Link to={`/subcontractors/${s.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{s.businessName}</strong>
                <span className="muted">{profileLine(s)}</span>
              </div>
              {s.status === 'active' && s.accountStatus === 'active' && s.documentsOk === false && <span className="status-chip status-chip--pending">Documents needed</span>}
              {s.status === 'expired' && <StatusChip status="expired" />}
              {s.accountStatus !== 'active' && <StatusChip status={s.accountStatus} />}
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
      <p className="center-text"><Link to="/subcontractors/requirements">Choose required documents</Link></p>
      {list.page && !list.page.mayInvite && <p className="muted small center-text">Is the business not on Buildora yet? Ask Buildora to let you invite new businesses.</p>}
    </>
  );
}
