// The order form (UI Design 7.16): supplier, project, delivery, then tick materials with a quantity
import { useState } from 'react';
import { Link } from 'react-router-dom';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money, priceText } from '../materials/money.js';
import { priceHints } from '../materials/benchmark.js';
import SupplierPicker from './SupplierPicker.jsx';
import { estimate, quantityText, TIMES } from './orderText.js';

export default function OrderForm({ order, suppliers, projects, materials, costCodes, gstRate, benchmarks = [], submitLabel, onSave }) {
  const [form, setForm] = useState({
    supplierId: order?.supplierId || '', projectId: order?.projectId || '', costCodeId: order?.costCodeId || '',
    deliverOn: order?.deliverOn || '', timeOfDay: order?.timeOfDay || 'any', notes: order?.notes || '',
  });
  // materialId -> quantity text; being in here means ticked
  const [picked, setPicked] = useState(() => Object.fromEntries((order?.items || []).map((i) => [i.materialId, quantityText(i.quantity)])));
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  const ids = Object.keys(picked);
  const byId = new Map(materials.map((m) => [m.id, m]));
  const benchmarkOf = new Map(benchmarks.map((b) => [b.materialId, b]));
  const text = q.trim().toLowerCase();
  // Ticked items always stay in view; the rest are this supplier's, plus items with no supplier
  const visible = materials.filter((m) => m.id in picked
    || ((showAll || !m.supplierId || m.supplierId === form.supplierId) && m.name.toLowerCase().includes(text)));
  const total = estimate(ids.map((id) => ({ ...byId.get(id), quantity: picked[id] })), gstRate);
  const unpriced = ids.filter((id) => byId.get(id).unitPrice === null).length;

  function toggle(id) {
    setPicked((p) => {
      if (!(id in p)) return { ...p, [id]: '1' };
      const { [id]: removed, ...rest } = p;
      return rest;
    });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave({ ...form, items: ids.map((id) => ({ materialId: id, quantity: picked[id] })) });
    } catch (err) {
      // The API names a wrong quantity "items.2.quantity": show it on that item
      const fields = {};
      for (const [key, value] of Object.entries(err.fields || {})) {
        const line = /^items\.(\d+)\./.exec(key);
        fields[line ? `item:${ids[line[1]]}` : key] = value;
      }
      setErrors(fields);
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <SupplierPicker suppliers={suppliers} value={form.supplierId} error={errors.supplierId} onChange={(supplierId) => setForm((f) => ({ ...f, supplierId }))} />
        <div className="field">
          <label htmlFor="projectId">Project</label>
          <select {...field('projectId')} error={undefined} className="select select--block" aria-invalid={errors.projectId ? true : undefined}>
            <option value="">Choose…</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          {errors.projectId && <p className="field__error">{errors.projectId}</p>}
        </div>
        <div className="field">
          <label htmlFor="costCodeId">Cost code <span className="muted">(optional)</span></label>
          <select {...field('costCodeId')} error={undefined} className="select select--block" aria-invalid={errors.costCodeId ? true : undefined}>
            <option value="">No cost code</option>
            {costCodes.map((c) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}
          </select>
          {errors.costCodeId ? <p className="field__error">{errors.costCodeId}</p> : <p className="field__hint">The part of the budget this order comes out of</p>}
        </div>
        <Field {...field('deliverOn')} label="Deliver on" type="date" />
        <div className="field">
          <label htmlFor="timeOfDay">Time</label>
          <select {...field('timeOfDay')} error={undefined} className="select select--block">
            {TIMES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
      </section>

      <section className="card">
        <h2 className="card__title">Items from your materials library</h2>
        <input className="search" type="search" aria-label="Search items" placeholder="Search items" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="check">
          <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          Show other suppliers’ items too
        </label>
        {errors.items && <p className="field__error">{errors.items}</p>}
        {visible.length === 0 && (form.supplierId || text || showAll
          ? <p className="muted">No items to show. <Link to="/materials">Open Materials</Link></p>
          : <p className="muted">Choose a supplier to see its items.</p>)}
        <ul className="sample-list">
          {visible.map((m) => (
            <li key={m.id} className="sample-list__row">
              <label className="check order-pick">
                <input type="checkbox" checked={m.id in picked} onChange={() => toggle(m.id)} aria-label={m.name} />
                <span>{m.name}<br /><span className="muted small">{priceText(m)}</span></span>
              </label>
              {m.id in picked && (
                <div className="order-qty">
                  <input inputMode="decimal" aria-label={`Quantity of ${m.name}`} aria-invalid={errors[`item:${m.id}`] ? true : undefined}
                    value={picked[m.id]} onChange={(e) => setPicked((p) => ({ ...p, [m.id]: e.target.value }))} />
                  <span className="muted small">{m.unit}</span>
                </div>
              )}
              {m.id in picked && priceHints(m, benchmarkOf.get(m.id), gstRate, form.supplierId).map((h) => (
                <p key={h.text} className={`order-hint small ${h.warn ? 'warn-text' : 'muted'}`}>{h.text}</p>
              ))}
              {errors[`item:${m.id}`] && <p className="field__error">{errors[`item:${m.id}`]}</p>}
            </li>
          ))}
        </ul>
        <p className="order-total">
          <strong>{ids.length} {ids.length === 1 ? 'item' : 'items'} · {money(total.subtotal)} excl. GST</strong>
          <span className="muted small">GST {money(total.gst)} · Total {money(total.total)}</span>
          {unpriced > 0 && <span className="warn-text small">{unpriced} without a price. The supplier will be asked for it.</span>}
        </p>
      </section>

      <section className="card"><Field {...field('notes')} label="Notes for the supplier" optional as="textarea" rows={3} /></section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
