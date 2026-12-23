// The asset form, shared by "Add asset" and "Edit"
import { useState } from 'react';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { CATEGORIES } from './labels.js';

const FIELDS = ['name', 'category', 'makeModel', 'serialNumber', 'keptAt', 'purchasedOn', 'purchasePrice', 'notes'];

export default function AssetForm({ asset, submitLabel, onSave }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, asset?.[k] ?? ''])));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave(form);
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={handleSubmit} noValidate>
      <ErrorBox title={message} />
      <Field {...field('name')} label="Name" placeholder="For example Mini excavator" autoComplete="off" />
      <div className="field">
        <label htmlFor="category">Type</label>
        <select id="category" className="select select--block" value={form.category} onChange={field('category').onChange} aria-invalid={errors.category ? true : undefined}>
          <option value="">Choose…</option>
          {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {errors.category && <p className="field__error">{errors.category}</p>}
      </div>
      <Field {...field('makeModel')} label="Make and model" optional placeholder="For example Kubota U17" autoComplete="off" />
      <Field {...field('serialNumber')} label="Serial number or rego" optional autoComplete="off" />
      <Field {...field('keptAt')} label="Kept at" optional hint="Where it stands when nobody uses it" placeholder="For example Yard" autoComplete="off" />
      <Field {...field('purchasedOn')} label="Bought on" optional type="date" />
      <Field {...field('purchasePrice')} label="Price without GST (AUD)" optional inputMode="decimal" placeholder="0.00" autoComplete="off" />
      <Field {...field('notes')} label="Notes" optional as="textarea" rows={3} />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
