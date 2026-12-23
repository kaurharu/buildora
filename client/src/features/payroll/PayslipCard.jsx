// What one person earns in a pay run, line by line
import { Link } from 'react-router-dom';
import { money } from '../materials/money.js';
import { hoursText } from '../time/hours.js';

export default function PayslipCard({ slip, superRate, onRemoveExtra, busy }) {
  return (
    <section className="card">
      <h2 className="card__title">{slip.fullName}</h2>
      <ul className="sample-list">
        {slip.lines.map((l, n) => (
          <li key={n} className="sample-list__row">
            <span>
              {l.label}
              {l.minutes && <><br /><span className="muted small">{hoursText(l.minutes)} at {money(l.rate)} an hour</span></>}
              {l.kind === 'extra' && onRemoveExtra && (
                <><br /><button type="button" className="link-button small" disabled={busy} aria-label={`Remove ${l.label} of ${slip.fullName}`} onClick={() => onRemoveExtra(l.id)}>Remove</button></>
              )}
            </span>
            <span>{money(l.amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="details order-sums">
        <dt>Before tax</dt><dd>{money(slip.gross)}</dd>
        <dt>Tax</dt><dd>−{money(slip.tax)}</dd>
        {Number(slip.reimbursed) > 0 && <><dt>Claims paid back</dt><dd>{money(slip.reimbursed)}</dd></>}
        <dt>Pay to {slip.fullName.split(' ')[0]}</dt><dd>{money(slip.net)}</dd>
        <dt>Super {superRate}%</dt><dd>{money(slip.superAmount)}</dd>
      </dl>
      {slip.id && <Link to={`/payslips/${slip.id}`} className="btn btn--secondary btn--block">Open payslip</Link>}
    </section>
  );
}
