// The material form, shared by "Add material" and "Edit". Loads the lists it offers.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const TEXT_FIELDS = ['name', 'categoryId', 'itemTypeId', 'supplierId', 'dimensions', 'specification', 'unitPrice', 'notes'];

function SelectField({ id, label, optional, value, onChange, error, options }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {optional && <span className="muted">(optional)</span>}</label>
      <select id={id} className="select select--block" value={value} onChange={onChange} aria-invalid={error ? true : undefined}>
        <option value="">{optional ? 'None' : 'Choose…'}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </select>
      {error && <p className="field__error">{error}</p>}
    </div>
  );
}

// Active choices, plus the current one if it has been archived since
function choices(items, currentId, currentName, label) {
  const active = items.filter((i) => i.status === 'active').map((i) => ({ id: i.id, label: label(i) }));
  if (currentId && !active.some((o) => o.id === currentId)) active.push({ id: currentId, label: `${currentName} (archived)` });
  return active;
}

export default function MaterialForm({ material, submitLabel, onSave }) {
  const [form, setForm] = useState(() => ({
    ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, material?.[k] ?? ''])),
    priceIncludesGst: material?.priceIncludesGst ?? false,
  }));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: lists, error } = useLoad(async () => {
    const [categories, itemTypes, suppliers] = await Promise.all(
      ['material-categories', 'item-types', 'suppliers'].map((path) => api(`/api/v1/${path}`)),
    );
    return { categories: categories.items, itemTypes: itemTypes.items, suppliers: suppliers.items };
  }, []);

  if (error) return <p className="field__error">{error.message}</p>;
  if (!lists) return <p className="muted">Loading…</p>;

  const categories = choices(lists.categories, material?.categoryId, material?.categoryName, (c) => c.path);
  const itemTypes = choices(lists.itemTypes, material?.itemTypeId, material?.itemTypeName, (t) => `${t.name} (per ${t.unit})`);
  const suppliers = choices(lists.suppliers, material?.supplierId, material?.supplierName, (s) => s.businessName);
  if (!categories.length || !itemTypes.length) {
    return (
      <div className="card empty">
        <strong>Set up your lists first</strong>
        <p className="muted">A material needs a category (such as Timber) and an item type (such as Timber length, per m).</p>
        <Link className="btn btn--primary" to="/materials/setup">Set up categories and units</Link>
      </div>
    );
  }

  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const unit = lists.itemTypes.find((t) => t.id === form.itemTypeId)?.unit;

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
      <Field {...field('name')} label="Material name" placeholder="For example 90x45 MGP10 pine" autoComplete="off" />
      <SelectField {...field('categoryId')} label="Category" options={categories} />
      <SelectField {...field('itemTypeId')} label="Item type" options={itemTypes} />
      <Field {...field('unitPrice')} label={unit ? `Price per ${unit} (AUD)` : 'Price per unit (AUD)'} optional inputMode="decimal" placeholder="0.00" autoComplete="off" />
      <label className="check">
        <input type="checkbox" checked={form.priceIncludesGst} onChange={(e) => setForm((f) => ({ ...f, priceIncludesGst: e.target.checked }))} />
        Price includes GST
      </label>
      <SelectField {...field('supplierId')} label="Supplier" optional options={suppliers} />
      <Field {...field('dimensions')} label="Dimensions" optional placeholder="For example 90 x 45 mm, 6 m lengths" />
      <Field {...field('specification')} label="Specification" optional as="textarea" rows={3} />
      <Field {...field('notes')} label="Notes" optional as="textarea" rows={3} />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
