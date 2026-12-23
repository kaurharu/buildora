// The claims of all subcontractors, for the office that pays them (H4)
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { dueText, stateOf } from '../payments/labels.js';

export default function ProgressClaimCards({ list, empty }) {
  return (
    <>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{empty}</p></div>}
      <ul className="list">
        {list.items?.map((c) => {
          const [chip, label] = stateOf(c);
          return (
            <li key={c.id}>
              <Link to={`/progress-claims/${c.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{c.sellerName} · {c.number}</strong>
                  <span>{c.trade}, {c.projectName}</span>
                  <span className="muted">{money(c.total)}{c.gstRate > 0 && ' incl. GST'}</span>
                  <span className="muted small">{dueText(c)}</span>
                </div>
                <span className={`status-chip status-chip--${chip}`}>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
    </>
  );
}
