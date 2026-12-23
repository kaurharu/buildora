// Plan a hire, or change it before anyone is asked (G4)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { daysText } from './hireText.js';

const FIELDS = ['machine', 'supplierId', 'projectId', 'costCodeId', 'firstDay', 'lastDay', 'notes'];
const companyText = (c) => (c.hires ? `${c.name} (${c.rating} of 5 stars, ${c.hires === 1 ? '1 hire' : `${c.hires} hires`})` : c.name);

function HireForm({ hire, lists, onSave }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((k) => [k, hire?.[k] ?? ''])));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const select = (k, label, items, optional) => (
    <div className="field">
      <label htmlFor={k}>{label} {optional && <span className="muted">(optional)</span>}</label>
      <select id={k} className="select select--block" value={form[k]} onChange={field(k).onChange} aria-invalid={errors[k] ? true : undefined}>
        <option value="">{optional ? 'None' : 'Choose…'}</option>
        {items.map((i) => <option key={i.id} value={i.id}>{k === 'supplierId' ? companyText(i) : i.name}</option>)}
      </select>
      {errors[k] && <p className="field__error">{errors[k]}</p>}
    </div>
  );
  const days = form.firstDay && form.lastDay >= form.firstDay ? Math.round((Date.parse(form.lastDay) - Date.parse(form.firstDay)) / 86_400_000) + 1 : null;

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSave(form);
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }
  return (
    <form className="card" onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <Field {...field('machine')} label="What do you need?" maxLength={120} autoComplete="off" placeholder="For example 5 tonne excavator" />
      {select('supplierId', 'Hire company', lists.companies)}
      <p className="muted small">Not in the list? <Link to="/suppliers/new">Add it to your suppliers</Link> first.</p>
      {select('projectId', 'Project', lists.projects)}
      {select('costCodeId', 'Cost code', lists.costCodes, true)}
      <div className="row">
        <Field {...field('firstDay')} label="First day" type="date" />
        <Field {...field('lastDay')} label="Last day" type="date" />
      </div>
      {days && <p className="muted small">{daysText(days)}. Weekends count too.</p>}
      <Field {...field('notes')} label="Notes for the company" optional as="textarea" rows={3} maxLength={1000} placeholder="For example With a 600 mm bucket" />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}

export default function HireFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error } = useLoad(async () => {
    const [lists, old] = await Promise.all([api('/api/v1/hires/choices'), id && api(`/api/v1/hires/${id}`)]);
    return { lists, hire: old?.hire };
  }, [id]);
  async function save(body) {
    const { hire } = await api(`/api/v1/hires${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body });
    navigate(`/hires/${hire.id}`, { replace: true });
  }
  return (
    <div className="screen narrow">
      <Link to={id ? `/hires/${id}` : '/hires'} className="back-link">‹ {id ? 'Back' : 'Hire'}</Link>
      <h1>{id ? 'Change hire' : 'Hire equipment'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <HireForm lists={data.lists} hire={data.hire} onSave={save} />}
    </div>
  );
}
