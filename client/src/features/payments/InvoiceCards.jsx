// A list of worker invoices, for the worker and for the office
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { dueText, stateOf } from './labels.js';

export default function InvoiceCards({ list, showName, empty }) {
  return (
    <>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{empty}</p></div>}
      <ul className="list">
        {list.items?.map((i) => {
          const [chip, label] = stateOf(i);
          return (
            <li key={i.id}>
              <Link to={`/worker-invoices/${i.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{showName ? `${i.workerName} · ${i.number}` : i.number}</strong>
                  <span className="muted">{money(i.total)}{i.gstRate > 0 && ' incl. GST'}</span>
                  <span className="muted small">{dueText(i)}</span>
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
