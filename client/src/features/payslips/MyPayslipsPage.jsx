// Payslips (F6): everything this person was paid, newest first
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';

export default function MyPayslipsPage() {
  const list = usePages('/api/v1/payslips');
  return (
    <div className="screen narrow">
      <h1>Payslips</h1>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><strong>No payslips yet</strong><p className="muted">One appears here each time your office finishes a pay run.</p></div>}
      <ul className="list">
        {list.items?.map((s) => (
          <li key={s.id}>
            <Link to={`/payslips/${s.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{money(s.net)}</strong>
                <span className="muted">Payday {formatDay(s.payOn)}</span>
                <span className="muted small">{formatDay(s.firstDay)} to {formatDay(s.lastDay)}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
