// One order: what, where, when and how much
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { useOutbox, useSent } from '../../offline/hooks.js';
import { money, priceText } from '../materials/money.js';
import OrderCostCode from './OrderCostCode.jsx';
import OrderEmails from './OrderEmails.jsx';
import OrderDelivery from './OrderDelivery.jsx';
import OrderPipeline from './OrderPipeline.jsx';
import { deliveryText, quantityText, STATUS_CHIPS, STATUS_LABELS } from './orderText.js';

const CAN_REPRICE = ['sent', 'replied', 'confirmed', 'dispatched'];

export default function OrderDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, reload, setData } = useLoad(() => api(`/api/v1/orders/${id}`), [id]);
  const waiting = useOutbox().some((i) => i.kind === 'delivery' && i.data.orderId === id);
  useSent((item) => { if (item.kind === 'delivery' && item.data.orderId === id) reload(); });
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const o = data.order;

  async function download() {
    setBusy(true);
    try {
      await downloadFile(`/api/v1/orders/${id}/pdf`, `${o.number}.pdf`);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/v1/orders/${id}`, { method: 'DELETE' });
      toast(`${o.number} deleted`);
      navigate('/orders', { replace: true });
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/orders" className="back-link">‹ Orders</Link>
      <div className="screen__head">
        <h1>{o.number}</h1>
        <span className={`status-chip status-chip--${STATUS_CHIPS[o.status]}`}>{STATUS_LABELS[o.status]}</span>
      </div>

      {waiting && <div className="info-box"><p>You recorded this delivery without internet. It is <Link to="/unsent">waiting to be sent</Link>.</p></div>}
      {o.status !== 'draft' && <OrderPipeline order={o} onChange={(order) => setData({ order })} />}
      {o.status === 'delivered' && <OrderDelivery order={o} />}

      <section className="card">
        <dl className="details">
          <dt>Supplier</dt><dd>{o.supplierName}<br /><span className="muted small">{o.supplierEmail}</span></dd>
          <dt>Project</dt><dd><Link to={`/projects/${o.projectId}`}>{o.projectName}</Link></dd>
          <dt>Cost code</dt><dd><OrderCostCode order={o} onChange={(order) => setData({ order })} /></dd>
          <dt>Deliver to</dt><dd>{o.deliveryAddress || 'No address on the project yet'}</dd>
          <dt>Deliver on</dt><dd>{deliveryText(o)}{o.overdue && <strong className="warn-text"> · Overdue</strong>}</dd>
          {o.notes && <><dt>Notes</dt><dd>{o.notes}</dd></>}
          {o.createdByName && <><dt>Raised by</dt><dd>{o.createdByName}</dd></>}
        </dl>
      </section>

      <section className="card">
        <h2 className="card__title">Items</h2>
        <ul className="sample-list">
          {o.items.map((i) => (
            <li key={i.materialId} className="sample-list__row">
              <div>
                <strong>{quantityText(i.quantity)} {i.unit} · {i.name}</strong>
                <span className="muted small">{priceText(i)}</span>
              </div>
              <span>{i.lineTotal === null ? 'To confirm' : money(i.lineTotal)}</span>
            </li>
          ))}
        </ul>
        <dl className="details order-sums">
          <dt>Subtotal excl. GST</dt><dd>{money(o.subtotal)}</dd>
          <dt>GST</dt><dd>{money(o.gst)}</dd>
          <dt>Total</dt><dd>{money(o.total)}</dd>
        </dl>
        {o.unpricedCount > 0 && <p className="warn-text small">{o.unpricedCount} without a price, not in the total.</p>}
        {CAN_REPRICE.includes(o.status) && <Link className="btn btn--secondary" to={`/orders/${id}/prices`}>Update prices</Link>}
      </section>

      {o.status === 'draft'
        ? <Link className="btn btn--primary btn--block" to={`/orders/${id}/email`}>Write email to supplier</Link>
        : <OrderEmails order={o} onChange={(order) => setData({ order })} onReplied={o.status === 'sent' ? reload : undefined} />}
      <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={download}>Download PDF</button>
      {o.status !== 'draft' && <Link className="btn btn--secondary btn--block" to={`/orders/new?from=${id}`}>Reorder</Link>}
      {o.status === 'draft' && (
        <>
          <Link className="btn btn--secondary btn--block" to={`/orders/${id}/edit`}>Edit order</Link>
          {asking ? (
            <div className="card">
              <p>Delete {o.number}? This cannot be undone.</p>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Keep it</button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Delete draft</button>
          )}
        </>
      )}
    </div>
  );
}
