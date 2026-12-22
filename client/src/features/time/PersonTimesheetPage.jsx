// One person's week: check it, correct it, approve it (F3, F6)
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { workerType } from '../employees/labels.js';
import EntryDetails from './EntryDetails.jsx';
import VisitForm from './VisitForm.jsx';
import WeekPicker from './WeekPicker.jsx';
import { hoursText } from './hours.js';

function RemoveForm({ onRemove, onCancel }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  async function submit(e) {
    e.preventDefault();
    try {
      await onRemove(reason);
    } catch (err) {
      setError(err.fields?.reason || err.message);
    }
  }
  return (
    <form onSubmit={submit} noValidate>
      <Field id="remove-reason" label="Why remove these hours?" value={reason} onChange={(e) => setReason(e.target.value)} error={error} maxLength={200} autoComplete="off" hint="The worker sees this too" />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--danger">Remove hours</button>
      </div>
    </form>
  );
}

export default function PersonTimesheetPage() {
  const { userId } = useParams();
  const [params, setParams] = useSearchParams();
  const week = params.get('week') || '';
  const toast = useToast();
  const url = `/api/v1/timesheets/${userId}`;
  const { data, error, setData, reload } = useLoad(() => api(`${url}?week=${encodeURIComponent(week)}`), [url, week]);
  const [action, setAction] = useState(null); // { kind: 'add' | 'change' | 'remove', id }
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { person, weekStart, today, entries, totalMinutes, projects } = data;
  const waiting = entries.filter((e) => e.clockedOutAt && !e.approved);
  const waitingMinutes = waiting.reduce((sum, e) => sum + e.workedMinutes, 0);
  const anyApproved = entries.some((e) => e.approved);
  const isThisWeek = (new Date(today) - new Date(weekStart)) / 86_400_000 < 7;
  const anyOpen = entries.some((e) => !e.clockedOutAt);

  // Hours can move to another week when their day changes, so follow the answer there
  const show = (fresh, text) => {
    setData(fresh);
    if (fresh.weekStart !== weekStart) setParams({ week: fresh.weekStart }, { replace: true });
    setAction(null);
    setMessage(null);
    toast(text);
  };
  const post = (path, body, method = 'POST') => api(`${url}${path}`, { method, body });

  async function run(path, body, text) {
    setBusy(true);
    try {
      show(await post(path, body), text);
    } catch (err) {
      setMessage(err.message);
      if (err.code === 'HOURS_CHANGED') await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to={`/timesheets?week=${weekStart}`} className="back-link">‹ Timesheets</Link>
      <h1>{person.fullName}</h1>
      <p className="muted">{workerType(person)}</p>
      <WeekPicker weekStart={weekStart} today={today} />
      <ErrorBox title={message} />

      <section className="card">
        <p>Total: <strong>{hoursText(totalMinutes)}</strong></p>
        {waiting.length > 0 && (
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => run('/approve', { week: weekStart, minutes: waitingMinutes }, 'Hours approved')}>
            Approve {hoursText(waitingMinutes)}
          </button>
        )}
        {waiting.length === 0 && anyApproved && <p className="muted">All finished hours in this week are approved.</p>}
        {anyOpen && <p className="field__hint">An entry that is still clocked in cannot be approved yet. Change it to clock them out.</p>}
        {anyApproved && <button type="button" className="link-button small" disabled={busy} onClick={() => run('/undo-approval', { week: weekStart }, 'Approval undone')}>Undo approval</button>}
      </section>

      {entries.length === 0 && <div className="card empty"><p className="muted">No hours in this week.</p></div>}
      <ul className="list">
        {entries.map((e) => (
          <li key={e.id} className="list-card crew-card">
            <EntryDetails entry={e} />
            {e.approved && <span className="chip">Approved</span>}
            {!e.approved && action?.id !== e.id && (
              <div className="entry-actions">
                <button type="button" className="link-button small" onClick={() => setAction({ kind: 'change', id: e.id })}>Change</button>
                <button type="button" className="link-button small danger-link" onClick={() => setAction({ kind: 'remove', id: e.id })}>Remove</button>
              </div>
            )}
            {action?.id === e.id && action.kind === 'change' && (
              <VisitForm entry={e} projects={projects} onCancel={() => setAction(null)} onSave={async (body) => show(await post(`/entries/${e.id}`, body, 'PUT'), 'Hours changed')} />
            )}
            {action?.id === e.id && action.kind === 'remove' && (
              <RemoveForm onCancel={() => setAction(null)} onRemove={async (reason) => show(await post(`/entries/${e.id}/remove`, { reason }), 'Hours removed')} />
            )}
          </li>
        ))}
      </ul>
      {action?.kind === 'add' ? (
        <section className="card add-hours">
          <h2 className="card__title">Add hours</h2>
          <VisitForm projects={projects} defaultDay={isThisWeek ? today : weekStart} onCancel={() => setAction(null)} onSave={async (body) => show(await post('/entries', body), 'Hours added')} />
        </section>
      ) : (
        <button type="button" className="btn btn--secondary btn--block" onClick={() => setAction({ kind: 'add' })}>+ Add hours</button>
      )}
    </div>
  );
}
