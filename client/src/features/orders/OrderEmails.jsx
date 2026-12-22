// The conversation about an order, oldest first (UI Design 7.17)
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';

const when = (iso) => new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function OrderEmails({ orderId }) {
  const { data, error } = useLoad(() => api(`/api/v1/orders/${orderId}/emails`), [orderId]);
  return (
    <section className="card">
      <h2 className="card__title">Emails</h2>
      {error && <p className="field__error">{error.message}</p>}
      {data?.items.map((e) => (
        <article key={e.id} className={`order-email order-email--${e.direction}`}>
          <p className="muted small">{e.direction === 'out' ? `Sent to ${e.to}` : `From ${e.from}`} · {when(e.sentAt)}</p>
          <strong>{e.subject}</strong>
          <p className="order-email__body">{e.body}</p>
        </article>
      ))}
    </section>
  );
}
