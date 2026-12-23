// What a subcontractor bought for a job (H8). The same card for both businesses.
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import { stateOf } from '../payments/labels.js';
import { formatDay } from '../projects/labels.js';

export default function JobExpenses({ jobId }) {
  const { data, error } = useLoad(() => api(`/api/v1/job-expenses/job/${jobId}`), [jobId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data || (!data.mine && data.items.length === 0)) return null;
  return (
    <section className="card">
      <h2 className="card__title">Expenses</h2>
      {data.items.length === 0 && <p className="muted">Did you buy something for this job that the contractor should pay back? Add it with the receipt.</p>}
      <ul className="sample-list">
        {data.items.map((e) => {
          const [chip, label] = stateOf(e);
          return (
            <li key={e.id} className="sample-list__row">
              <div>
                <Link to={`/job-expenses/${e.id}`}>{e.description}</Link>
                <span className="muted small">{money(e.amount)} · {formatDay(e.spentOn)}</span>
              </div>
              <span className={`status-chip status-chip--${chip}`}>{e.claimNumber ? `On ${e.claimNumber}` : label}</span>
            </li>
          );
        })}
      </ul>
      {data.mine && <Link className="btn btn--secondary btn--block" to={`/jobs-for-others/${jobId}/expenses/new`}>+ Add an expense</Link>}
    </section>
  );
}
