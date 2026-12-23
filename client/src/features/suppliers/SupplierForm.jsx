// The supplier form, shared by "Add supplier" and "Edit"
import { useState } from 'react';
import AddressField from '../../components/AddressField.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const FIELDS = ['businessName', 'contactName', 'businessType', 'products', 'email', 'phone', 'abn', 'address', 'notes'];

export default function SupplierForm({ supplier, submitLabel, onSave }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, supplier?.[k] || ''])));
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
      <Field {...field('businessName')} label="Business name" autoComplete="off" />
      <Field {...field('email')} label="Order email" type="email" hint="Orders are sent to this address" autoComplete="off" />
      <Field {...field('contactName')} label="Contact name" optional autoComplete="off" />
      <Field {...field('phone')} label="Phone" optional type="tel" autoComplete="off" />
      <Field {...field('businessType')} label="Business type" optional placeholder="For example Timber yard" />
      <Field {...field('products')} label="Products supplied" optional as="textarea" rows={3} placeholder="For example Pine framing, LVL beams" />
      <Field {...field('abn')} label="ABN" optional inputMode="numeric" hint="11 digits" />
      <AddressField id="address" label="Address" optional value={form.address} error={errors.address}
        onText={(address) => setForm((f) => ({ ...f, address }))} onPick={(a) => setForm((f) => ({ ...f, address: a.label }))} />
      <Field {...field('notes')} label="Notes" optional as="textarea" rows={3} />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}
