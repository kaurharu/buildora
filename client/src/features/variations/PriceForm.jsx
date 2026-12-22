// The builder's answer to a request: cost, markup and extra days, with the client's price worked out while typing
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { priceOf } from './variationText.js';

export default function PriceForm({ variation: v, onSaved, onCancel }) {
  const toast = useToast();
  const { data, error } = useLoad(() => Promise.all([api('/api/v1/cost-codes'), api('/api/v1/quotes/defaults')]), []);
  const [form, setForm] = useState({
    costAmount: v.costAmount ?? '', markupPct: String(v.markupPct ?? 15), extraDays: String(v.extraDays ?? 0), costCodeId: v.costCodeId ?? '', reply: v.reply ?? '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const [codes, { gstRate }] = data;
  const sums = priceOf(form.costAmount, form.markupPct, gstRate);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const { variation } = await api(`/api/v1/variations/${v.id}/price`, { method: 'PUT', body: form });
      toast('The client can see this price now');
      onSaved(variation);
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">Cost and time</h2>
      <ErrorBox title={message} />
      <div className="row">
        <Field {...field('costAmount')} label="Your cost" inputMode="decimal" autoComplete="off" hint="Without GST" />
        <Field {...field('markupPct')} label="Markup %" inputMode="decimal" autoComplete="off" />
      </div>
      <Field {...field('extraDays')} label="Extra days" inputMode="numeric" autoComplete="off" hint="How much later the project ends. 0 if it changes nothing." />
      <div className="field">
        <label htmlFor="costCodeId">Cost code <span className="muted">(optional)</span></label>
        <select {...field('costCodeId')} error={undefined} className="select select--block" aria-invalid={errors.costCodeId ? true : undefined}>
          <option value="">None</option>
          {codes.items.filter((c) => c.status === 'active' || c.id === v.costCodeId).map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
        </select>
        {errors.costCodeId && <p className="field__error">{errors.costCodeId}</p>}
      </div>
      <Field {...field('reply')} label="Message for the client" optional as="textarea" rows={3} maxLength={2000} />
      <dl className="details order-sums">
        <dt>Price excl. GST</dt><dd>{money(sums.subtotal)}</dd>
        <dt>GST</dt><dd>{money(sums.gst)}</dd>
        <dt>Total for the client</dt><dd>{money(sums.total)}</dd>
      </dl>
      <p className="muted small">The client sees the price, the extra days and your message, never your cost or markup.</p>
      <div className="row">
        {onCancel && <button type="button" className="btn btn--link" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : 'Send price to client'}</button>
      </div>
    </form>
  );
}
