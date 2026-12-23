// Tax rates and thresholds for the whole platform (K2). A change is planned ahead; values in use never change.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';
import { money } from '../materials/money.js';

const ABOUT = {
  gst_rate: ['GST', 'Added to quotes, variations, invoices and orders.'],
  super_rate: ['Super guarantee', 'Paid on top of wages. Used by pay runs, from the payday.'],
  no_abn_rate: ['Withholding without an ABN', 'Kept back from a supplier who gives no ABN. Used when payroll is added.'],
  no_abn_threshold: ['Payments without withholding, up to', 'Smaller payments need no ABN. Without GST.'],
};
const valueText = (key, value) => (key === 'no_abn_threshold' ? money(value) : `${value}%`);
const EMPTY = { key: '', value: '', effectiveFrom: '' };

export default function TaxSettingsPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api('/api/v1/admin/tax-settings'));
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function add(e) {
    e.preventDefault();
    setErrors({});
    try {
      setData(await api('/api/v1/admin/tax-settings', { method: 'POST', body: form }));
      setForm(EMPTY);
      toast('New value planned');
    } catch (err) {
      setErrors(err.fields || { value: err.message });
    }
  }

  async function remove(id) {
    try {
      setData(await api(`/api/v1/admin/tax-settings/${id}`, { method: 'DELETE' }));
      toast('Removed');
    } catch (err) {
      toast(err.message);
    }
  }

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <h1>Tax rates</h1>
      <p className="muted">These apply to every contractor. Check a new value on the ATO website before you plan it.</p>
      {data.items.map(({ key, current, upcoming, earlier }) => (
        <section key={key} className="card">
          <h2 className="card__title">{ABOUT[key][0]}</h2>
          <p><strong>{valueText(key, current.value)}</strong> <span className="muted small">since {formatDay(current.effectiveFrom)}</span></p>
          <p className="muted small">{ABOUT[key][1]}</p>
          {upcoming.map((u) => (
            <p key={u.id}>
              Changes to <strong>{valueText(key, u.value)}</strong> on {formatDay(u.effectiveFrom)}{' '}
              <button type="button" className="link-button small" aria-label={`Remove ${valueText(key, u.value)} from ${formatDay(u.effectiveFrom)}`} onClick={() => remove(u.id)}>Remove</button>
            </p>
          ))}
          {earlier.map((v) => <p key={v.id} className="muted small">Before: {valueText(key, v.value)} from {formatDay(v.effectiveFrom)}</p>)}
        </section>
      ))}
      <form className="card" onSubmit={add} noValidate>
        <h2 className="card__title">Plan a change</h2>
        <div className="field">
          <label htmlFor="key">What changes</label>
          <select id="key" className="select select--block" value={form.key} onChange={set('key')} aria-invalid={errors.key ? true : undefined}>
            <option value="">Choose…</option>
            {data.items.map(({ key }) => <option key={key} value={key}>{ABOUT[key][0]}</option>)}
          </select>
          {errors.key && <p className="field__error">{errors.key}</p>}
        </div>
        <Field id="value" label="New value" inputMode="decimal" autoComplete="off" value={form.value} onChange={set('value')} error={errors.value} hint={form.key === 'no_abn_threshold' ? 'In dollars' : 'In percent, for example 12.5'} />
        <Field id="effectiveFrom" label="First day" type="date" value={form.effectiveFrom} onChange={set('effectiveFrom')} error={errors.effectiveFrom} />
        <button className="btn btn--primary btn--block" type="submit">Plan this change</button>
      </form>
    </div>
  );
}
