// Prices of one material over time (E10): the usual price, the newest price per supplier, and every price we know
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from './money.js';

const DAY = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayText = (day) => DAY.format(new Date(`${day}T00:00:00Z`));
const SOURCES = { library: 'Your library', quote: 'Price you were told' };
const EMPTY = { supplierId: '', unitPrice: '', priceIncludesGst: false, day: '', note: '' };

function QuoteForm({ materialId, onDone, onCancel }) {
  const suppliers = useLoad(() => api('/api/v1/suppliers'), []);
  const [form, setForm] = useState(() => ({ ...EMPTY, day: new Intl.DateTimeFormat('en-CA').format(new Date()) }));
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const field = (k) => ({ id: `quote-${k}`, value: form[k], error: error?.fields?.[k], onChange: (e) => set(k, e.target.value) });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api(`/api/v1/materials/${materialId}/prices`, { method: 'POST', body: form }));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={error?.message ?? suppliers.error?.message} />
      <div className="field">
        <label htmlFor="quote-supplierId">Who told you the price?</label>
        <select id="quote-supplierId" className="select select--block" value={form.supplierId} aria-invalid={error?.fields?.supplierId ? true : undefined} onChange={(e) => set('supplierId', e.target.value)}>
          <option value="">Choose…</option>
          {suppliers.data?.items.map((s) => <option key={s.id} value={s.id}>{s.businessName}</option>)}
        </select>
        {error?.fields?.supplierId && <p className="field__error">{error.fields.supplierId}</p>}
      </div>
      <Field {...field('unitPrice')} label="Their price" inputMode="decimal" placeholder="7.80" />
      <label className="check">
        <input type="checkbox" checked={form.priceIncludesGst} onChange={(e) => set('priceIncludesGst', e.target.checked)} />
        Their price includes GST
      </label>
      <Field {...field('day')} label="Day" type="date" />
      <Field {...field('note')} label="Note" optional placeholder="On the phone, from 50 pieces" />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save their price'}</button>
      <button type="button" className="btn btn--secondary btn--block" onClick={onCancel}>Cancel</button>
    </form>
  );
}

export default function PriceHistory({ material }) {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/materials/${material.id}/prices`), [material.id]);
  const [adding, setAdding] = useState(false);

  async function remove(id) {
    try {
      setData(await api(`/api/v1/materials/${material.id}/prices/${id}`, { method: 'DELETE' }));
      toast('Price deleted');
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">Prices over time</h2>
      <p className="muted small">All prices are without GST, so you can compare them.</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.usual && (
        <p>You usually pay <strong>{money(data.usual.price)}</strong> per {material.unit}. <span className="muted small">Average of {data.usual.orders} {data.usual.orders === 1 ? 'order' : 'orders'} in the last 12 months</span></p>
      )}
      {data?.offers.length > 0 && (
        <>
          <h3>Newest price per supplier</h3>
          <ul className="sample-list">
            {data.offers.map((o, i) => (
              <li key={o.supplierId} className="sample-list__row">
                <span>{o.supplierName}<br /><span className="muted small">{dayText(o.day)}{i === 0 && data.offers.length > 1 && ' · cheapest'}</span></span>
                <strong>{money(o.price)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      {data?.items.length > 0 && (
        <details>
          <summary>All prices ({data.items.length})</summary>
          <ul className="sample-list">
            {data.items.map((p) => (
              <li key={p.id} className="sample-list__row">
                <span>
                  {dayText(p.day)} · {p.supplierName ?? 'No supplier'}<br />
                  <span className="muted small">{p.orderId ? <Link to={`/orders/${p.orderId}`}>{p.orderNumber}</Link> : SOURCES[p.source]}{p.note && ` · ${p.note}`}</span>
                </span>
                <span className="price-cell">
                  <strong>{money(p.price)}</strong> <span className="muted small">per {p.unit}</span>
                  {p.source === 'quote' && <button type="button" className="link-button" aria-label={`Delete the price of ${p.supplierName} from ${dayText(p.day)}`} onClick={() => remove(p.id)}>Delete</button>}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {data?.items.length === 0 && <p className="muted">No prices yet. They appear when you save a price or send an order.</p>}
      {data && (adding
        ? <QuoteForm materialId={material.id} onCancel={() => setAdding(false)} onDone={(next) => { setData(next); setAdding(false); toast('Price saved'); }} />
        : <button type="button" className="btn btn--secondary btn--block" onClick={() => setAdding(true)}>+ Add a price from a supplier</button>)}
    </section>
  );
}
