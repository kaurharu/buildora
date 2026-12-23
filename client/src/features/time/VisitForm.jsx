// The office adds hours, or changes an entry. Every change needs a reason, which the worker sees.
import { useState } from 'react';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { BREAKS, dayBox, momentAfter, momentOn, timeBox } from './hours.js';

export default function VisitForm({ entry, projects, defaultDay, onSave, onCancel }) {
  const start = entry && new Date(entry.clockedInAt);
  const end = entry?.clockedOutAt && new Date(entry.clockedOutAt);
  const first = {
    projectId: entry?.projectId || (projects.length === 1 ? projects[0].id : ''),
    day: start ? dayBox(start) : defaultDay,
    from: start ? timeBox(start) : '',
    to: end ? timeBox(end) : '',
  };
  const [form, setForm] = useState({ ...first, breakMinutes: entry?.breakMinutes ?? 0, reason: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  // A break set by a worker may not be one of the usual lengths
  const breaks = BREAKS.some(([m]) => m === Number(form.breakMinutes)) ? BREAKS : [...BREAKS, [form.breakMinutes, `${form.breakMinutes} minutes`]];
  // A closed project is not in the list, but its old hours keep it
  const options = !entry || projects.some((p) => p.id === entry.projectId) ? projects : [...projects, { id: entry.projectId, name: entry.projectName }];

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    const missing = Object.fromEntries([['day', 'Choose a day'], ['from', 'Enter a time'], ['to', 'Enter a time']].filter(([k]) => !form[k]));
    if (Object.keys(missing).length) return setErrors(missing);
    // Untouched times keep their seconds, so correcting only the break never shifts the hours
    const sameStart = entry && form.day === first.day && form.from === first.from;
    const clockedInAt = sameStart ? entry.clockedInAt : momentOn(form.day, form.from);
    const clockedOutAt = sameStart && end && form.to === first.to ? entry.clockedOutAt : momentAfter(clockedInAt, form.to);
    setBusy(true);
    try {
      await onSave({ projectId: form.projectId, clockedInAt, clockedOutAt, breakMinutes: Number(form.breakMinutes), reason: form.reason });
    } catch (err) {
      if (err.fields) setErrors({ ...err.fields, from: err.fields.clockedInAt, to: err.fields.clockedOutAt });
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <div className="field">
        <label htmlFor="visit-project">Project</label>
        <select id="visit-project" className="select select--block" value={form.projectId} onChange={set('projectId')}>
          <option value="">Choose…</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {errors.projectId && <p className="field__error">{errors.projectId}</p>}
      </div>
      <Field id="visit-day" label="Day" type="date" value={form.day} onChange={set('day')} error={errors.day} />
      <div className="row">
        <Field id="visit-from" label="Start" type="time" value={form.from} onChange={set('from')} error={errors.from} />
        <Field id="visit-to" label="End" type="time" value={form.to} onChange={set('to')} error={errors.to} />
      </div>
      <div className="field">
        <label htmlFor="visit-break">Unpaid break</label>
        <select id="visit-break" className="select select--block" value={form.breakMinutes} onChange={set('breakMinutes')}>
          {breaks.map(([m, text]) => <option key={m} value={m}>{text}</option>)}
        </select>
        {errors.breakMinutes && <p className="field__error">{errors.breakMinutes}</p>}
      </div>
      <Field id="visit-reason" label="Reason" value={form.reason} onChange={set('reason')} error={errors.reason} maxLength={200} autoComplete="off" hint="The worker sees this too" />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save hours</button>
      </div>
    </form>
  );
}
