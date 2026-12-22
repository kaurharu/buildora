// Roster (3.5): the office plans a week. A worker or supervisor sees their own next shifts.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import WeekPicker, { addDays } from '../time/WeekPicker.jsx';
import { clockText } from '../time/hours.js';

const URL = '/api/v1/roster';
const dayName = (date, style = 'long') => new Date(`${date}T00:00:00`).toLocaleDateString('en-AU', { weekday: style, day: 'numeric', month: 'short' });
const times = (s) => `${clockText(s.startsAt)} to ${clockText(s.endsAt)}`;

function MyRoster() {
  const { data, error } = useLoad(() => api(`${URL}/mine`));
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <h1>My roster</h1>
      {data.shifts.length === 0 && <div className="card empty"><strong>No shifts planned</strong><p className="muted">Your office has not planned any shifts for you yet.</p></div>}
      <ul className="list">
        {data.shifts.map((s) => (
          <li key={s.id}>
            <Link to={`/projects/${s.projectId}`} className="list-card">
              <div className="list-card__main">
                <strong>{dayName(s.day)}</strong>
                <span>{times(s)}</span>
                <span className="muted">{[s.projectName, s.address].filter(Boolean).join(' · ')}</span>
                {s.note && <span className="small">{s.note}</span>}
              </div>
              {s.day === data.today && <span className="chip">Today</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShiftForm({ days, people, projects, onSave, onCancel }) {
  const [form, setForm] = useState({ userId: '', projectId: projects.length === 1 ? projects[0].id : '', days: [], startsAt: '07:00', endsAt: '15:30', note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggle = (day) => setForm((f) => ({ ...f, days: f.days.includes(day) ? f.days.filter((d) => d !== day) : [...f.days, day] }));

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

  const choice = (id, label, options, key) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="select select--block" value={form[key]} onChange={set(key)}>
        <option value="">Choose…</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.fullName || o.name}</option>)}
      </select>
      {errors[key] && <p className="field__error">{errors[key]}</p>}
    </div>
  );

  return (
    <form className="card roster-form" onSubmit={submit} noValidate>
      <h2 className="card__title">Add shifts</h2>
      <ErrorBox title={message} />
      {choice('shift-person', 'Person', people, 'userId')}
      {choice('shift-project', 'Project', projects, 'projectId')}
      <fieldset className="field">
        <legend>Days</legend>
        <div className="chips-select">
          {days.map((day) => (
            <button key={day} type="button" className={`chip-toggle${form.days.includes(day) ? ' is-on' : ''}`} aria-pressed={form.days.includes(day)} onClick={() => toggle(day)}>{dayName(day, 'short')}</button>
          ))}
        </div>
        {errors.days && <p className="field__error">{errors.days}</p>}
      </fieldset>
      <div className="row">
        <Field id="shift-start" label="Start" type="time" value={form.startsAt} onChange={set('startsAt')} error={errors.startsAt} />
        <Field id="shift-end" label="End" type="time" value={form.endsAt} onChange={set('endsAt')} error={errors.endsAt} />
      </div>
      <Field id="shift-note" label="Note" optional value={form.note} onChange={set('note')} error={errors.note} maxLength={200} autoComplete="off" hint="For example Bring the long ladder" />
      <p className="muted small">The person gets one notification. They join the project’s team if they are not on it yet, so they can clock in.</p>
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save shifts</button>
      </div>
    </form>
  );
}

function OfficeRoster() {
  const [params] = useSearchParams();
  const week = params.get('week') || '';
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`${URL}?week=${encodeURIComponent(week)}`), [week]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { weekStart, today, shifts, people, projects } = data;
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const openDays = days.filter((d) => d >= today);
  const free = people.filter((p) => !shifts.some((s) => s.userId === p.id));

  async function run(path, options, text) {
    setBusy(true);
    try {
      const fresh = await api(`${URL}${path}`, options);
      setData(fresh);
      toast(text(fresh));
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  const copy = () => run('/copy', { method: 'POST', body: { week: weekStart } }, ({ copied, skipped }) =>
    `${copied} copied${skipped ? `, ${skipped} left out because they no longer fit` : ''}`);

  return (
    <div className="screen">
      <h1>Roster</h1>
      <WeekPicker weekStart={weekStart} today={today} allowFuture />
      {openDays.length > 0 && !adding && (
        <div className="quick-actions">
          <button type="button" className="btn btn--primary" onClick={() => setAdding(true)}>+ Add shifts</button>
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={copy}>Copy the week before</button>
        </div>
      )}
      {adding && (
        <ShiftForm key={weekStart} days={openDays} people={people} projects={projects} onCancel={() => setAdding(false)}
          onSave={async (body) => { setData(await api(URL, { method: 'POST', body })); setAdding(false); toast('Shifts saved'); }} />
      )}
      {free.length > 0 && <p className="muted small">No shifts this week: {free.map((p) => p.fullName).join(', ')}</p>}
      <div className="roster">
        {days.map((day) => (
          <section key={day} className={`roster__day${day === today ? ' is-today' : ''}`} aria-label={dayName(day)}>
            <h2>{dayName(day, 'short')}</h2>
            {!shifts.some((s) => s.day === day) && <p className="muted small">Nobody</p>}
            {shifts.filter((s) => s.day === day).map((s) => (
              <div key={s.id} className="roster__shift">
                <strong>{s.fullName}</strong>
                <span className="small">{times(s)}</span>
                <span className="muted small">{s.projectName}</span>
                {s.note && <span className="small">{s.note}</span>}
                {day >= today && (
                  <button type="button" className="link-button small danger-link" disabled={busy} aria-label={`Remove ${s.fullName} on ${dayName(day)}`}
                    onClick={() => run(`/${s.id}`, { method: 'DELETE' }, () => 'Shift removed')}>Remove</button>
                )}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

export default function RosterPage() {
  return ['owner', 'office_admin'].includes(useAuth().user.role) ? <OfficeRoster /> : <MyRoster />;
}
