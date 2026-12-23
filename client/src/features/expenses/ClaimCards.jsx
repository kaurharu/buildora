// A list of expense claims, for the worker and for the office
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { stateOf } from '../payments/labels.js';
import { formatDay } from '../projects/labels.js';

export default function ClaimCards({ list, showName, empty }) {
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
              <Link to={`/expense-claims/${c.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{showName ? `${c.workerName} · ${money(c.amount)}` : money(c.amount)}</strong>
                  <span className="muted">{c.description}</span>
                  <span className="muted small">{formatDay(c.spentOn)} · {c.projectName}</span>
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
