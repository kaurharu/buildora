// Add or change a service or paper (G3)
import { useState } from 'react';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { KINDS } from './checkText.js';

export default function CheckForm({ check, submitLabel, onSave, onCancel }) {
  const [form, setForm] = useState({ kind: check?.kind ?? 'service', title: check?.title ?? '', dueOn: check?.dueOn ?? '', repeatMonths: check?.repeatMonths ?? '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const paper = form.kind === 'paper';

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave(form);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      {!check && (
        <div className="field">
          <label htmlFor="check-kind">What is it?</label>
          <select id="check-kind" className="select select--block" value={form.kind} onChange={set('kind')}>
            {Object.entries(KINDS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
      )}
      <Field id="check-title" label="What" value={form.title} error={errors.title} onChange={set('title')} maxLength={80} autoComplete="off" placeholder={paper ? 'For example Rego or insurance' : 'For example Oil change'} />
      <Field id="check-due" label={paper ? 'Valid until' : 'Due on'} type="date" value={form.dueOn} error={errors.dueOn} onChange={set('dueOn')} />
      <Field id="check-repeat" label="Repeats every (months)" optional inputMode="numeric" value={form.repeatMonths} error={errors.repeatMonths} onChange={set('repeatMonths')} autoComplete="off" placeholder="For example 12" />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}
