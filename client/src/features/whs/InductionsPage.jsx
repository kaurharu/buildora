// Site inductions (I4): one for each project. The office writes them, the team of the project signs them.
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDay } from '../projects/labels.js';
import { stateChip } from './inductionText.js';

export default function InductionsPage() {
  const { role } = useAuth().user;
  const isOffice = ['owner', 'office_admin'].includes(role);
  const { data, error } = useLoad(() => api('/api/v1/inductions'), []);
  const chip = (p) => {
    if (!p.hasInduction) return ['archived', 'Not written'];
    if (p.mine) return stateChip(p.mine.state);
    if (!p.people) return ['archived', 'No team yet'];
    return p.done === p.people ? ['active', 'All done'] : ['pending', `${p.done} of ${p.people} done`];
  };
  return (
    <div className="screen narrow">
      {isOffice && <Link to="/whs" className="back-link">‹ WHS</Link>}
      <h1>Site inductions</h1>
      <p className="muted">{isOffice ? 'What everyone has to know before they work on a site.' : 'Read the rules of each site and sign them before you start there.'}</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><p className="muted">{isOffice ? 'You have no open projects.' : 'There is no induction for your projects.'}</p></div>}
      <ul className="list">
        {data?.items.map((p) => {
          const [colour, label] = chip(p);
          return (
            <li key={p.id}>
              <Link to={`/inductions/${p.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{p.name}</strong>
                  {p.mine?.expiresOn && <span className="muted small">{p.mine.state === 'expired' ? 'Ended on' : 'Valid until'} {formatDay(p.mine.expiresOn)}</span>}
                  {p.mine && role === 'supervisor' && <span className="muted small">Team: {p.done} of {p.people} done</span>}
                </div>
                <span className={`status-chip status-chip--${colour}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
