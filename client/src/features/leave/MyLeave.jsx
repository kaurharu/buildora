// A person's own leave: balances, a request form and their requests (F2)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { hoursText } from '../time/hours.js';
import { balanceText, daysText, LEAVE_TYPES, usualHours } from './labels.js';

const URL = '/api/v1/leave';

function AskForm({ types, onDone }) {
  const empty = { type: types.length === 1 ? types[0] : '', firstDay: '', lastDay: '', hours: null, note: '' };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const paid = ['annual', 'personal'].includes(form.type);
  const hours = form.hours ?? usualHours(form.firstDay, form.lastDay); // our suggestion until they type their own

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      onDone(await api(URL, { method: 'POST', body: { ...form, hours: paid ? hours : undefined } }));
      setForm(empty);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} noValidate>
      <h2 className="card__title">{types[0] === 'unavailable' ? 'Days you cannot work' : 'Ask for leave'}</h2>
      <ErrorBox title={message} />
      {types.length > 1 && (
        <div className="field">
          <label htmlFor="leave-type">Kind of leave</label>
          <select id="leave-type" className="select select--block" value={form.type} onChange={set('type')}>
            <option value="">Choose…</option>
            {types.map((t) => <option key={t} value={t}>{LEAVE_TYPES[t]}</option>)}
          </select>
          {errors.type && <p className="field__error">{errors.type}</p>}
        </div>
      )}
      <div className="row">
        <Field id="leave-first" label="First day" type="date" value={form.firstDay} onChange={set('firstDay')} error={errors.firstDay} />
        <Field id="leave-last" label="Last day" type="date" value={form.lastDay} onChange={set('lastDay')} error={errors.lastDay} />
      </div>
      {paid && <Field id="leave-hours" label="Hours of leave" inputMode="decimal" autoComplete="off" value={hours} onChange={set('hours')} error={errors.hours} hint="7.6 hours for each weekday. Change it if you work other hours, or if there is a public holiday." />}
      <Field id="leave-note" label="Note" optional value={form.note} onChange={set('note')} error={errors.note} maxLength={300} autoComplete="off" />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>Send to the office</button>
    </form>
  );
}

export default function MyLeave() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`${URL}/mine`));
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { types, balance, requests } = data;

  async function cancel(id) {
    try {
      setData(await api(`${URL}/${id}/cancel`, { method: 'POST' }));
      toast('Cancelled');
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <div className="screen narrow">
      <h1>Leave</h1>
      {balance && (
        <div className="budget-stats leave-stats">
          <div className="budget-stat"><span className="muted small">Annual leave</span><strong>{balanceText(balance.annualMinutes)}</strong></div>
          <div className="budget-stat"><span className="muted small">Personal leave</span><strong>{balanceText(balance.personalMinutes)}</strong></div>
        </div>
      )}
      {types.length === 1 && types[0] === 'unpaid' && <p className="muted">Paid leave is for full time and part time staff. Ask your office if you think this is wrong.</p>}
      <AskForm types={types} onDone={(fresh) => { setData(fresh); toast('Sent to the office'); }} />
      <h2 className="form-section">Your requests</h2>
      {requests.length === 0 && <div className="card empty"><p className="muted">No requests yet.</p></div>}
      <ul className="list">
        {requests.map((r) => (
          <li key={r.id} className="list-card">
            <div className="list-card__main">
              <strong>{daysText(r)}</strong>
              <span className="muted">{LEAVE_TYPES[r.type]}{r.paidMinutes > 0 && ` · ${hoursText(r.paidMinutes)}`}</span>
              {r.note && <span className="small">{r.note}</span>}
              {r.declineReason && <span className="small">Reason: {r.declineReason}</span>}
              {r.canCancel && <button type="button" className="link-button small leave-cancel" aria-label={`Cancel ${daysText(r)}`} onClick={() => cancel(r.id)}>Cancel</button>}
            </div>
            <StatusChip status={r.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
