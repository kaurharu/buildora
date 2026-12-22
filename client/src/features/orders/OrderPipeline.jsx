// Where the order is (2.17), and the button for what happens next
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import { STATUS_LABELS } from './orderText.js';

const STEPS = ['sent', 'replied', 'confirmed', 'dispatched', 'delivered'];
const NEXT = { sent: ['confirm', 'Mark as confirmed'], replied: ['confirm', 'Mark as confirmed'], confirmed: ['dispatch', 'Mark as dispatched'] };

export default function OrderPipeline({ order, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const at = STEPS.indexOf(order.status);
  const next = NEXT[order.status];

  async function move(action) {
    setBusy(true);
    try {
      const res = await api(`/api/v1/orders/${order.id}/status`, { method: 'POST', body: { action } });
      onChange(res.order);
      toast(`${order.number}: ${STATUS_LABELS[res.order.status]}`);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <ol className="pipeline" aria-label="Order progress">
        {STEPS.map((step, i) => (
          <li key={step} className={i <= at ? 'is-done' : undefined} aria-current={i === at ? 'step' : undefined}>{STATUS_LABELS[step]}</li>
        ))}
      </ol>
      {next && <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => move(next[0])}>{next[1]}</button>}
      {order.status !== 'delivered' && (
        <Link className={`btn btn--block btn--${next ? 'secondary' : 'primary'}`} to={`/orders/${order.id}/delivery`}>Record delivery</Link>
      )}
      {['confirmed', 'dispatched', 'delivered'].includes(order.status) && (
        <button type="button" className="btn btn--link" disabled={busy} onClick={() => move('undo')}>Undo “{STATUS_LABELS[order.status]}”</button>
      )}
    </section>
  );
}
