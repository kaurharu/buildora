// Subcontractors tab of a project (CR-06): one row per trade, who does it and how far it is
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import PackageChip from '../workPackages/PackageChip.jsx';
import { datesText } from '../workPackages/packageText.js';

function Row({ w }) {
  return (
    <>
      <div className="list-card__main">
        <strong>{w.trade.name}</strong>
        {w.subcontractor && <span>{w.subcontractor.businessName}</span>}
        <span className="muted small">{[w.stage?.name, datesText(w), w.agreedPrice && money(w.agreedPrice)].filter(Boolean).join(' · ')}</span>
      </div>
      <PackageChip status={w.status} />
    </>
  );
}

export default function SubcontractorsTab({ data }) {
  const projectId = data.project.id;
  const { data: list, error } = useLoad(() => api(`/api/v1/projects/${projectId}/work-packages`), [projectId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!list) return <p className="muted">Loading…</p>;
  // Only the office can open one: it shows the money
  const office = Boolean(list.items[0] && 'agreedPrice' in list.items[0]);

  return (
    <>
      {list.items.length === 0 && (
        <div className="card empty">
          <strong>No trades yet</strong>
          <p className="muted">{data.permissions.canManage ? 'Add each trade this project needs, for example Painter, then choose who does it.' : 'The office adds the trades and who does them.'}</p>
        </div>
      )}
      <ul className="list">
        {list.items.map((w) => (
          <li key={w.id}>
            {office ? <Link to={`/work-packages/${w.id}`} className="list-card"><Row w={w} /></Link> : <div className="list-card"><Row w={w} /></div>}
          </li>
        ))}
      </ul>
      {data.permissions.canManage && <Link className="btn btn--primary btn--block" to={`/projects/${projectId}/subcontractors/new`}>+ Add a trade</Link>}
    </>
  );
}
