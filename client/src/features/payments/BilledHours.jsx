// The visits on an invoice and what they add up to
import { hoursText } from '../time/hours.js';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';

export default function BilledHours({ lines, bill }) {
  return (
    <>
      <ul className="sample-list">
        {lines.map((l, n) => (
          <li key={n} className="sample-list__row">
            <span>{formatDay(l.day)} · {l.projectName}<br /><span className="muted small">{hoursText(l.minutes)} at {money(l.rate)} an hour</span></span>
            <span>{money(l.amount)}</span>
          </li>
        ))}
      </ul>
      <dl className="details order-sums">
        {bill.gstRate > 0 && <><dt>Subtotal excl. GST</dt><dd>{money(bill.subtotal)}</dd><dt>GST {bill.gstRate}%</dt><dd>{money(bill.gst)}</dd></>}
        <dt>Total</dt><dd>{money(bill.total)}</dd>
      </dl>
    </>
  );
}
