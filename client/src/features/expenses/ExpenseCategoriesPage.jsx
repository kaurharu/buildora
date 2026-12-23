// Expense categories (CT-05): each business makes its own, and says which cost code they land on
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';

const URL = '/api/v1/expense-categories';
const EMPTY = { id: null, name: '', costCodeId: '' };

export default function ExpenseCategoriesPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(URL));
  const [form, setForm] = useState(EMPTY); // with an id: changing that one
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function send(path, options, done) {
    setErrors({});
    setBusy(true);
    try {
      setData(await api(`${URL}${path}`, options));
      setForm(EMPTY);
      if (done) toast(done);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  const save = (e) => {
    e.preventDefault();
    const body = { name: form.name, costCodeId: form.costCodeId };
    send(form.id ? `/${form.id}` : '', { method: form.id ? 'PUT' : 'POST', body }, 'Category saved');
  };

  return (
    <div className="screen narrow">
      <Link to="/payments" className="back-link">‹ Expenses and payments</Link>
      <h1>Expense categories</h1>
      <p className="muted">Workers choose one of these on a claim. The cost code is where the money lands in the project’s budget.</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && (
        <div className="card empty">
          <strong>No categories yet</strong>
          <p className="muted">Start with 6 common ones, or add your own below.</p>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => send('/starter', { method: 'POST' }, 'Starter list added')}>Add the starter list</button>
        </div>
      )}
      {data?.items.length > 0 && (
        <section className="card">
          <ul className="sample-list">
            {data.items.map((c) => {
              const archived = c.status === 'archived';
              return (
                <li key={c.id} className="sample-list__row">
                  <span>{c.name} {archived && <StatusChip status="archived" />}<br /><span className="muted small">{c.costCode ?? 'No cost code yet'}</span></span>
                  <span className="row">
                    {!archived && <button type="button" className="filter" aria-label={`Edit ${c.name}`} onClick={() => { setForm({ id: c.id, name: c.name, costCodeId: c.costCodeId ?? '' }); setErrors({}); }}>Edit</button>}
                    <button type="button" className="filter" disabled={busy} aria-label={`${archived ? 'Restore' : 'Archive'} ${c.name}`} onClick={() => send(`/${c.id}/${archived ? 'restore' : 'archive'}`, { method: 'POST' })}>{archived ? 'Restore' : 'Archive'}</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {data && (
        <form className="card" onSubmit={save} noValidate>
          <h2 className="card__title">{form.id ? 'Change category' : 'New category'}</h2>
          <Field id="name" label="Name" autoComplete="off" maxLength={60} value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="field">
            <label htmlFor="costCodeId">Cost code <span className="muted">(optional)</span></label>
            <select id="costCodeId" className="select select--block" value={form.costCodeId} onChange={(e) => setForm({ ...form, costCodeId: e.target.value })}>
              <option value="">Choose later</option>
              {data.costCodes.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
            </select>
            {errors.costCodeId && <p className="field__error">{errors.costCodeId}</p>}
          </div>
          <div className="row">
            {form.id && <button type="button" className="btn btn--link" onClick={() => setForm(EMPTY)}>Cancel</button>}
            <button type="submit" className="btn btn--secondary" disabled={busy}>{form.id ? 'Save category' : 'Add category'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
