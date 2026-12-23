// Expenses of subcontractors that are paid on their own, for the office that pays them (H8)
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { stateOf } from '../payments/labels.js';
import { formatDay } from '../projects/labels.js';

export default function JobExpenseCards({ list, empty }) {
  return (
    <>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{empty}</p></div>}
      <ul className="list">
        {list.items?.map((e) => {
          const [chip, label] = stateOf(e);
          return (
            <li key={e.id}>
              <Link to={`/job-expenses/${e.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{e.subName} · {money(e.amount)}</strong>
                  <span className="muted">{e.description}</span>
                  <span className="muted small">{formatDay(e.spentOn)} · {e.projectName}</span>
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
