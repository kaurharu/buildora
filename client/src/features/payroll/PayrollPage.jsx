// Payroll (F6): start a pay run, and see what earlier ones came to
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { usePages } from '../../hooks/usePages.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import LoadMore from '../../components/LoadMore.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { dayBox } from '../time/hours.js';

const URL = '/api/v1/pay-runs';

// Monday of last week: the week that is usually paid next
function lastMonday() {
  const day = new Date();
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) - 7);
  return dayBox(day);
}

// Only while there is super still to pay
function superText(r) {
  if (r.status === 'draft' || r.superPaidOn || Number(r.superAmount) === 0) return null;
  return `Super ${r.superDueOn < dayBox(new Date()) ? 'was due' : 'due'} ${formatDay(r.superDueOn)}`;
}

function NewRun({ onCancel }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ firstDay: lastMonday(), weeks: 1, payOn: dayBox(new Date()) });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, type: 'date', value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function start(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const { payRun } = await api(URL, { method: 'POST', body: form });
      navigate(`/payroll/${payRun.id}`);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={start} noValidate>
      <h2 className="card__title">New pay run</h2>
      <ErrorBox title={message} />
      <div className="field">
        <label htmlFor="weeks">Pay for</label>
        <select id="weeks" className="select select--block" value={form.weeks} onChange={(e) => setForm({ ...form, weeks: Number(e.target.value) })}>
          <option value={1}>One week</option>
          <option value={2}>Two weeks</option>
        </select>
      </div>
      <Field {...field('firstDay')} label="First week" hint="Any day of that week. The run starts on its Monday." />
      <Field {...field('payOn')} label="Payday" hint="Decides which tax and super rates count" />
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Start</button>
      </div>
    </form>
  );
}

export default function PayrollPage() {
  const list = usePages(URL);
  const [adding, setAdding] = useState(false);
  return (
    <div className="screen narrow">
      <div className="screen__head">
        <h1>Payroll</h1>
        {!adding && <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>+ New pay run</button>}
      </div>
      <p className="muted">For people on a TFN. ABN workers send you an invoice instead.</p>
      {adding && <NewRun onCancel={() => setAdding(false)} />}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && !adding && <div className="card empty"><strong>No pay runs yet</strong><p className="muted">Approve the hours in Timesheets first, then start one here.</p></div>}
      <ul className="list">
        {list.items?.map((r) => {
          const draft = r.status === 'draft';
          return (
            <li key={r.id}>
              <Link to={`/payroll/${r.id}`} className="list-card">
                <div className="list-card__main">
                  <strong>{formatDay(r.firstDay)} to {formatDay(r.lastDay)}</strong>
                  <span className="muted">{r.number} · payday {formatDay(r.payOn)}</span>
                  {!draft && <span className="muted small">{r.people} {r.people === 1 ? 'person' : 'people'} · pay {money(r.net)} · tax {money(r.tax)} · super {money(r.superAmount)}</span>}
                  {superText(r) && <span className="small"><strong>{superText(r)}</strong></span>}
                </div>
                <span className={`status-chip status-chip--${draft ? 'pending' : 'active'}`}>{draft ? 'Draft' : 'Finalised'}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
