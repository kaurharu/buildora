// Plans of the platform: name and price. Which business has which plan is set on the page of that business.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';

const EMPTY = { name: '', monthPrice: '', description: '', status: 'active' };

function PlanForm({ plan = null, onSaved, onCancel }) {
  const [form, setForm] = useState(plan ? { ...plan, description: plan.description || '' } : EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const prefix = plan ? 'edit' : 'new';
  const field = (k) => ({ id: `${prefix}-${k}`, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      const { name, monthPrice, description, status } = form;
      onSaved(await api(plan ? `/api/v1/admin/plans/${plan.id}` : '/api/v1/admin/plans', { method: plan ? 'PUT' : 'POST', body: { name, monthPrice, description, ...(plan && { status }) } }));
      if (!plan) setForm(EMPTY);
    } catch (err) {
      setErrors(err.fields || { name: err.message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">{plan ? `Change ${plan.name}` : 'Add a plan'}</h2>
      <Field {...field('name')} label="Name" maxLength={60} placeholder="Small team" />
      <Field {...field('monthPrice')} label="Price a month" inputMode="decimal" autoComplete="off" hint="In dollars, with GST" />
      <Field {...field('description')} label="What it includes" optional as="textarea" rows={2} maxLength={300} />
      {plan && (
        <label className="check">
          <input type="checkbox" checked={form.status === 'archived'} onChange={(e) => setForm((f) => ({ ...f, status: e.target.checked ? 'archived' : 'active' }))} />
          <span>Archived. Contractors who have it keep it, but nobody new gets it.</span>
        </label>
      )}
      <div className="row">
        {plan && <button type="button" className="btn btn--link" onClick={onCancel}>Cancel</button>}
        <button type="submit" className="btn btn--primary" disabled={busy}>{plan ? 'Save' : 'Add plan'}</button>
      </div>
    </form>
  );
}

export default function PlansPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api('/api/v1/admin/plans'));
  const [editing, setEditing] = useState(null);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const saved = (next) => {
    setData(next);
    setEditing(null);
    toast('Plan saved');
  };
  return (
    <div className="screen narrow">
      <h1>Plans</h1>
      <p className="muted">What contractors pay for Buildora. Payments happen outside Buildora: open a contractor to choose their plan and note until when they paid.</p>
      {data.items.length === 0 && <div className="card empty"><strong>No plans yet</strong></div>}
      <ul className="list">
        {data.items.map((p) => (editing === p.id
          ? <li key={p.id}><PlanForm plan={p} onSaved={saved} onCancel={() => setEditing(null)} /></li>
          : (
            <li key={p.id} className="list-card">
              <div className="list-card__main">
                <strong>{p.name} · {money(p.monthPrice)} a month</strong>
                {p.description && <span className="muted">{p.description}</span>}
                <span className="muted small">{p.tenantCount} {p.tenantCount === 1 ? 'contractor' : 'contractors'}{p.status === 'archived' && ' · archived'}</span>
              </div>
              <button type="button" className="btn btn--secondary" aria-label={`Change ${p.name}`} onClick={() => setEditing(p.id)}>Change</button>
            </li>
          )))}
      </ul>
      <PlanForm onSaved={saved} />
    </div>
  );
}
