// The money of one job (H4): what was claimed, approved, paid and kept back. The same card for both businesses.
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import { dueText, stateOf } from '../payments/labels.js';
import { claimName } from './claimText.js';

export default function ProgressClaims({ jobId }) {
  const { data, error } = useLoad(() => api(`/api/v1/progress-claims/job/${jobId}`), [jobId]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return null;
  const { summary: s, items, next } = data;
  return (
    <section className="card">
      <h2 className="card__title">Progress claims</h2>
      <dl className="details order-sums">
        <dt>Agreed price</dt><dd>{money(s.price)}</dd>
        <dt>Claimed</dt><dd>{money(s.claimed)}</dd>
        <dt>Approved</dt><dd>{money(s.approved)}</dd>
        <dt>Paid</dt><dd>{money(s.paid)}</dd>
        {s.retentionPct > 0 && <><dt>Retention held</dt><dd>{money(s.held)}</dd></>}
        <dt>Left to claim</dt><dd>{money(s.left)}</dd>
      </dl>
      <p className="muted small">All amounts are without GST.</p>
      {items.length === 0 && <p className="muted">No claims yet.</p>}
      <ul className="sample-list">
        {items.map((c) => {
          const [chip, label] = stateOf(c);
          return (
            <li key={c.id} className="sample-list__row">
              <div>
                <Link to={`/progress-claims/${c.id}`}>{c.number}: {claimName(c)}</Link>
                <span className="muted small">{money(c.total)}{c.gstRate > 0 && ' incl. GST'} · {dueText(c)}</span>
              </div>
              <span className={`status-chip status-chip--${chip}`}>{label}</span>
            </li>
          );
        })}
      </ul>
      {next?.kind && <Link className="btn btn--primary btn--block" to={`/jobs-for-others/${jobId}/claim`}>{next.kind === 'retention' ? 'Claim the retention' : 'New progress claim'}</Link>}
      {next?.why && <p className="muted small">{next.why}</p>}
    </section>
  );
}
