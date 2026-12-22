// What arrived: any short or damaged items, and the docket photo (E8)
import { Link } from 'react-router-dom';
import { dayText, problemText } from './orderText.js';

export default function OrderDelivery({ order }) {
  const problems = order.items.map((i) => ({ ...i, problem: problemText(i) })).filter((i) => i.problem);
  return (
    <section className="card">
      <h2 className="card__title">Delivery</h2>
      <p>Received {dayText(order.deliveredOn)}{order.receivedByName && ` by ${order.receivedByName}`}</p>
      {problems.length === 0 ? <p className="muted">Everything arrived in good condition.</p> : (
        <div className="price-alert" role="status">
          <ul className="plain-list">
            {problems.map((i) => <li key={i.materialId}><strong>{i.name}</strong><br />{i.problem}</li>)}
          </ul>
          <p>Use Reply under Emails to tell the supplier.</p>
        </div>
      )}
      {order.deliveryNotes && <p className="pre-line">{order.deliveryNotes}</p>}
      {order.docketUrl
        ? <a href={order.docketUrl} target="_blank" rel="noreferrer"><img className="photo-large" src={order.docketUrl} alt={`Delivery docket of ${order.number}`} /></a>
        : <p className="muted small">No docket photo.</p>}
      <Link className="btn btn--secondary" to={`/orders/${order.id}/delivery`}>Change delivery</Link>
    </section>
  );
}
