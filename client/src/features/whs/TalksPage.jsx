// Toolbox talks (I2): the office sees all of them, a supervisor the ones of their own projects
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { usePages } from '../../hooks/usePages.js';
import { formatDay } from '../projects/labels.js';

export default function TalksPage() {
  const isOffice = useAuth().user.role !== 'supervisor';
  const list = usePages('/api/v1/toolbox-talks');
  return (
    <div className="screen narrow">
      {isOffice && <Link to="/whs" className="back-link">‹ WHS</Link>}
      <h1>Toolbox talks</h1>
      <p className="muted">A short safety meeting on site, before the work starts.</p>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">No talks yet.</p></div>}
      <ul className="list">
        {list.items?.map((t) => (
          <li key={t.id}>
            <Link to={`/toolbox-talks/${t.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{t.topic}</strong>
                <span className="muted">{t.projectName}</span>
                <span className="muted small">{formatDay(t.heldOn)} · {t.signed} signed · {t.ledBy}</span>
              </div>
              <span className={`status-chip status-chip--${t.finishedAt ? 'active' : 'pending'}`}>{t.finishedAt ? 'Finished' : 'Not finished'}</span>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
      <Link className="btn btn--primary btn--block" to="/toolbox-talks/new">+ New toolbox talk</Link>
    </div>
  );
}
