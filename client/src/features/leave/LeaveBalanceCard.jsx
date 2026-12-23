// On the employee's page: what they have left, and the owner's starting balance (F2)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';
import { balanceText } from './labels.js';

export default function LeaveBalanceCard({ userId, canEdit }) {
  const toast = useToast();
  const url = `/api/v1/leave/balances/${userId}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  if (error || !data) return null;
  const { earnsLeave, balance } = data;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    try {
      setData(await api(url, { method: 'PUT', body: form }));
      setForm(null);
      toast('Leave balance saved');
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
    }
  }

  return (
    <section className="card">
      <h2 className="card__title">Leave</h2>
      {!earnsLeave ? (
        <p className="muted">No paid leave. Full time and part time staff earn it, so choose one of these under Job details if it applies.</p>
      ) : (
        <>
          <p>Annual leave: <strong>{balanceText(balance.annualMinutes)}</strong></p>
          <p>Personal leave: <strong>{balanceText(balance.personalMinutes)}</strong></p>
          <p className="muted small">
            {balance.from ? `Counted from your balance on ${formatDay(balance.from)}.` : 'Counted from zero, from the hours approved in Buildora.'} Approved leave is already taken off.
          </p>
          {canEdit && !form && <button type="button" className="btn btn--secondary" onClick={() => setForm({ from: '', annualHours: '', personalHours: '' })}>Set the balance</button>}
        </>
      )}
      {form && (
        <form onSubmit={save} noValidate>
          <ErrorBox title={message} />
          <Field id="leave-from" label="On the morning of" type="date" value={form.from} onChange={set('from')} error={errors.from} hint="Hours and leave from this day on are counted by Buildora" />
          <div className="row">
            <Field id="leave-annual" label="Annual, in hours" inputMode="decimal" autoComplete="off" value={form.annualHours} onChange={set('annualHours')} error={errors.annualHours} />
            <Field id="leave-personal" label="Personal, in hours" inputMode="decimal" autoComplete="off" value={form.personalHours} onChange={set('personalHours')} error={errors.personalHours} />
          </div>
          <div className="row">
            <button type="button" className="btn btn--secondary" onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" className="btn btn--primary">Save balance</button>
          </div>
        </form>
      )}
    </section>
  );
}
