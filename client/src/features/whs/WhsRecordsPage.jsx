// Safety records for each project (I5), closed ones too
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';

export default function WhsRecordsPage() {
  const { data, error } = useLoad(() => api('/api/v1/whs-records'), []);
  return (
    <div className="screen narrow">
      <Link to="/whs" className="back-link">‹ WHS</Link>
      <h1>Records of a project</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <p className="muted">Nobody can delete a safety record. Keep them for at least {data.keepYears} years after a project is closed.</p>}
      {data?.items.length === 0 && <div className="card empty"><p className="muted">You have no projects yet.</p></div>}
      <ul className="list">
        {data?.items.map((p) => (
          <li key={p.id}>
            <Link to={`/whs/records/${p.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{p.name}</strong>
                <span className="muted small">Incidents: {p.incidents} · Toolbox talks: {p.talks} · Inductions: {p.inductions} · SWMS: {p.swms}</span>
              </div>
              {p.status === 'closed' && <span className="status-chip status-chip--archived">Closed</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
