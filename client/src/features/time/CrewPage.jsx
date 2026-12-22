// Crew Clock-in (3.4): who is on my sites today, who forgot to clock out, and clocking someone in or out for them
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';
import { BREAKS, clockText, hoursText, momentAfter, timeBox, timeText } from './hours.js';

const URL = '/api/v1/time-entries/crew';

function status(w) {
  if (w.open?.forgotten) return `Not clocked out since ${formatDay(w.open.workDate)}, ${timeText(w.open.clockedInAt)}`;
  if (w.open?.here) return `On site since ${timeText(w.open.clockedInAt)}`;
  if (w.open) return 'Clocked in at another site';
  if (w.hasDone) return 'Finished for now';
  if (w.rosteredAt) return `Rostered from ${clockText(w.rosteredAt)}, not here yet`;
  return 'Not clocked in today';
}

// One form for both: arrived at, or left at with the break
function ClockForm({ worker, projectId, onDone, onCancel }) {
  const { open } = worker;
  // For a forgotten clock-out nobody knows the time yet, so the box starts empty
  const [time, setTime] = useState(() => (open?.forgotten ? '' : timeBox(new Date())));
  const [breakMinutes, setBreakMinutes] = useState(0);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (!time) return setErrors({ time: 'Enter a time' });
    setBusy(true);
    try {
      const body = open
        ? { leftAt: momentAfter(open.clockedInAt, time), breakMinutes, reason }
        : { projectId, userId: worker.id, arrivedAt: new Date(new Date().setHours(...time.split(':').map(Number), 0, 0)).toISOString(), reason };
      onDone(await api(open ? `${URL}/${open.id}/clock-out` : URL, { method: 'POST', body }), open ? 'Clocked out' : 'Clocked in');
    } catch (err) {
      if (err.fields) setErrors({ ...err.fields, time: err.fields.arrivedAt || err.fields.leftAt });
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <Field id="time" label={open ? 'Left at' : 'Arrived at'} type="time" value={time} onChange={(e) => setTime(e.target.value)} error={errors.time} hint={open?.forgotten ? `On ${formatDay(open.workDate)}. Ask them if you are not sure.` : undefined} />
      {open && (
        <div className="field">
          <label htmlFor="break">Unpaid break</label>
          <select id="break" className="select select--block" value={breakMinutes} onChange={(e) => setBreakMinutes(Number(e.target.value))}>
            {BREAKS.map(([m, text]) => <option key={m} value={m}>{text}</option>)}
          </select>
          {errors.breakMinutes && <p className="field__error">{errors.breakMinutes}</p>}
        </div>
      )}
      <Field id="reason" label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} maxLength={200} autoComplete="off" hint="For example Phone was flat. The worker sees it too." />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{open ? 'Save clock-out' : 'Save clock-in'}</button>
      </div>
    </form>
  );
}

export default function CrewPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(URL));
  const [editing, setEditing] = useState(null);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const forgotten = data.sites.flatMap((s) => s.workers).filter((w) => w.open?.forgotten).length;
  const done = (fresh, text) => {
    setData(fresh);
    setEditing(null);
    toast(text);
  };

  return (
    <div className="screen narrow">
      <h1>Crew today</h1>
      <p className="muted">{formatDay(data.date)}</p>
      {forgotten > 0 && <ErrorBox title={`${forgotten === 1 ? '1 person' : `${forgotten} people`} forgot to clock out`}>Enter the time they left, so their hours are right.</ErrorBox>}
      {data.sites.length === 0 && <div className="card empty"><p className="muted">You are not on any site yet. The office adds you to a project.</p></div>}
      {data.sites.map((site) => (
        <section key={site.id}>
          <h2 className="form-section">{site.name}</h2>
          <p className="muted small">{site.workers.filter((w) => w.open?.here && !w.open.forgotten).length} of {site.workers.length} on site now</p>
          {site.workers.length === 0 && <div className="card empty"><p className="muted">No workers on this site yet. The office adds them to the project.</p></div>}
          <ul className="list">
            {site.workers.map((w) => {
              const key = `${site.id}/${w.id}`;
              const canChange = !w.open || w.open.here;
              return (
                <li key={w.id} className="list-card crew-card">
                  <div className="list-card__main">
                    <strong>{w.fullName}</strong>
                    <span className={w.open?.forgotten ? 'field__error' : 'muted'}>{status(w)}</span>
                    {w.hasDone && <span className="small">{hoursText(w.doneMinutes)} done today</span>}
                    {w.leftElsewhere && <span className="small">Clocked out away from the site, or without a location</span>}
                  </div>
                  {canChange && editing !== key && (
                    <button type="button" className="btn btn--secondary" aria-label={`Clock ${w.open ? 'out' : 'in'} ${w.fullName}`} onClick={() => setEditing(key)}>
                      {w.open ? 'Clock out' : 'Clock in'}
                    </button>
                  )}
                  {editing === key && <ClockForm worker={w} projectId={site.id} onDone={done} onCancel={() => setEditing(null)} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
