// An allowance, a bonus or overtime for one person in a draft pay run
import { useState } from 'react';
import Field from '../../components/Field.jsx';

export default function ExtraForm({ people, onSave, onCancel, errors, busy }) {
  const [form, setForm] = useState({ userId: '', label: '', amount: '', withSuper: true });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  return (
    <form className="card" noValidate onSubmit={(e) => { e.preventDefault(); onSave(form); }}>
      <h2 className="card__title">Add an extra</h2>
      <div className="field">
        <label htmlFor="userId">Person</label>
        <select id="userId" className="select select--block" value={form.userId} onChange={set('userId')}>
          <option value="">Choose…</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.fullName}</option>)}
        </select>
        {errors.userId && <p className="field__error">{errors.userId}</p>}
      </div>
      <Field id="label" label="What for" autoComplete="off" maxLength={80} value={form.label} onChange={set('label')} error={errors.label} hint="For example Travel allowance, Bonus or Overtime" />
      <Field id="amount" label="Amount before tax" inputMode="decimal" autoComplete="off" value={form.amount} onChange={set('amount')} error={errors.amount} hint="Tax is worked out on it together with the hours" />
      <label className="check">
        <input type="checkbox" checked={form.withSuper} onChange={(e) => setForm({ ...form, withSuper: e.target.checked })} />
        Pay super on this
      </label>
      <p className="field__hint">Leave this on if you are not sure. Overtime often has no super.</p>
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Go back</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save extra</button>
      </div>
    </form>
  );
}
