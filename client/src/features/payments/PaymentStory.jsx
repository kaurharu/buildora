// Every step of a payment, oldest first (F5)
import { formatDay } from '../projects/labels.js';
import { dayBox, timeText } from '../time/hours.js';
import { STATUS_LABELS } from './labels.js';

export default function PaymentStory({ events }) {
  if (!events.length) return null;
  return (
    <section className="card">
      <h2 className="card__title">What happened</h2>
      <ol className="payment-story">
        {events.map((e) => (
          <li key={e.id}>
            <strong>{STATUS_LABELS[e.status]}</strong>
            <span className="muted small"> {formatDay(dayBox(new Date(e.at)))}, {timeText(e.at)}, {e.by}</span>
            {e.status === 'delayed' && <div className="small">Now expected on {formatDay(e.onDate)}. {e.reason}</div>}
            {e.status === 'rejected' && <div className="small">{e.reason}</div>}
            {e.status === 'paid' && <div className="small">Paid on {formatDay(e.onDate)}. Reference: {e.reference}</div>}
          </li>
        ))}
      </ol>
    </section>
  );
}
