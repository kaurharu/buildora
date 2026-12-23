// Work that another contractor gave to this business (CR-06)
import { Link, useSearchParams } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import PackageChip from './PackageChip.jsx';
import { datesText } from './packageText.js';

const GROUPS = [['new', 'New', 'No new jobs'], ['active', 'Active', 'No active jobs'], ['finished', 'Finished', 'No finished jobs']];

// Contractors that asked for our insurance and licences (H1)
function DocumentRequests() {
  const { data } = useLoad(() => api('/api/v1/document-requests'), []);
  if (!data?.items.length) return null;
  return (
    <section className="card">
      <h2 className="card__title">Documents</h2>
      <ul className="sample-list">
        {data.items.map((r) => (
          <li key={r.id} className="sample-list__row">
            <Link to={`/document-requests/${r.id}`}>{r.businessName}</Link>
            <span className={`status-chip status-chip--${r.shared && r.good ? 'active' : 'pending'}`}>{!r.good ? 'Something is missing' : r.shared ? 'Shared' : 'Ready to share'}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function JobsForOthersPage() {
  const [search, setSearch] = useSearchParams();
  const [group, , emptyText] = GROUPS.find(([key]) => key === search.get('show')) || GROUPS[0];
  const list = usePages(`/api/v1/jobs-for-others?group=${group}`);

  return (
    <div className="screen narrow">
      <h1>Jobs for other contractors</h1>
      <DocumentRequests />
      <div className="filters" role="group" aria-label="Show">
        {GROUPS.map(([key, label]) => (
          <button key={key} type="button" className={`filter${group === key ? ' is-active' : ''}`} aria-pressed={group === key} onClick={() => setSearch({ show: key }, { replace: true })}>{label}</button>
        ))}
      </div>
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{emptyText}</strong>
          {group === 'new' && <p className="muted">When another contractor sends you a job, you see it here and in your notifications.</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((j) => (
          <li key={j.id}>
            <Link to={`/jobs-for-others/${j.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{j.trade}: {j.project.name}</strong>
                <span>{j.contractor.businessName}</span>
                <span className="muted small">{[datesText(j), money(j.agreedPrice)].filter(Boolean).join(' · ')}</span>
              </div>
              <PackageChip received status={j.status} />
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
      <p className="center-text"><Link to="/ratings">Your ratings</Link></p>
    </div>
  );
}
