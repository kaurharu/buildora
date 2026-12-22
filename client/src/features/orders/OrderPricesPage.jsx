// The prices agreed with the supplier, for this order only (UI Design 7.17, "Update total")
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { estimate, quantityText } from './orderText.js';

function PricesForm({ order }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [items, setItems] = useState(order.items.map((i) => ({ ...i, unitPrice: i.unitPrice ?? '' })));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (index, values) => setItems((list) => list.map((i, n) => (n === index ? { ...i, ...values } : i)));
  const number = (text) => { const n = Number(String(text).replace(/[$,\s]/g, '')); return text === '' || Number.isNaN(n) ? null : n; };
  const total = estimate(items.map((i) => ({ ...i, unitPrice: number(i.unitPrice) })), order.gstRate);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await api(`/api/v1/orders/${order.id}/prices`, {
        method: 'PUT', body: { items: items.map(({ materialId, unitPrice, priceIncludesGst }) => ({ materialId, unitPrice, priceIncludesGst })) },
      });
      toast('Prices updated');
      navigate(`/orders/${order.id}`, { replace: true });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      {items.map((i, n) => (
        <section className="card" key={i.materialId}>
          <Field id={`price-${n}`} label={`${i.name}, price per ${i.unit}`} inputMode="decimal" value={i.unitPrice} error={errors[`items.${n}.unitPrice`]}
            hint={`${quantityText(i.quantity)} ${i.unit} ordered`} onChange={(e) => change(n, { unitPrice: e.target.value })} />
          <label className="check">
            <input type="checkbox" checked={i.priceIncludesGst} onChange={(e) => change(n, { priceIncludesGst: e.target.checked })} />
            Price includes GST
          </label>
        </section>
      ))}
      <p className="order-total"><strong>New total {money(total.total)}</strong><span className="muted small">It was {money(order.total)}</span></p>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save prices'}</button>
    </form>
  );
}

export default function OrderPricesPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/orders/${id}`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <Link to={`/orders/${id}`} className="back-link">‹ {data.order.number}</Link>
      <h1>Agreed prices</h1>
      <p className="muted">These prices are for this order only. Your materials library keeps its own.</p>
      <PricesForm key={id} order={data.order} />
    </div>
  );
}
