// The plan of one contractor, and until when they paid. The plans load only when the admin wants to change it.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { paymentText } from './planText.js';

export default function TenantPlan({ tenant: { id, plan }, onChange }) {
  const toast = useToast();
  const [plans, setPlans] = useState(null);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});

  async function edit() {
    try {
      const { items } = await api('/api/v1/admin/plans');
      setPlans(items.filter((p) => p.status === 'active' || p.id === plan?.id));
      setForm({ planId: plan?.id || '', paidUntil: plan?.paidUntil || '' });
    } catch (err) {
      toast(err.message);
    }
  }
  async function save(e) {
    e.preventDefault();
    try {
      onChange(await api(`/api/v1/admin/tenants/${id}/plan`, { method: 'PUT', body: form }));
      setForm(null);
      toast('Plan saved');
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message);
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">Plan</h2>
      {!form && (
        <>
          <p>{plan ? <><strong>{plan.name}</strong>, {money(plan.monthPrice)} a month</> : 'No plan yet'}</p>
          {plan && <p className={plan.payment === 'overdue' ? 'warn-text' : 'muted'}>{paymentText(plan).replace(/^./, (c) => c.toUpperCase())}</p>}
          <button type="button" className="btn btn--secondary" onClick={edit}>{plan ? 'Change plan or payment' : 'Choose a plan'}</button>
        </>
      )}
      {form && plans.length === 0 && <p>There are no plans yet. <Link to="/admin/plans">Add a plan</Link></p>}
      {form && plans.length > 0 && (
        <form onSubmit={save} noValidate>
          <div className="field">
            <label htmlFor="planId">Plan</label>
            <select id="planId" className="select select--block" value={form.planId} onChange={(e) => setForm({ ...form, planId: e.target.value })}>
              <option value="">No plan</option>
              {plans.map((p) => <option key={p.id} value={p.id}>{p.name}, {money(p.monthPrice)} a month</option>)}
            </select>
          </div>
          {form.planId && <Field id="paidUntil" label="Paid until" optional type="date" value={form.paidUntil} error={errors.paidUntil} onChange={(e) => setForm({ ...form, paidUntil: e.target.value })} />}
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" className="btn btn--primary">Save plan</button>
          </div>
        </form>
      )}
    </section>
  );
}
