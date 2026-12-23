// The bookings of one machine from today on, and a form to add one (G1)
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';

const daysText = (b) => (b.firstDay === b.lastDay ? formatDay(b.firstDay) : `${formatDay(b.firstDay)} to ${formatDay(b.lastDay)}`);

function BookingForm({ projects, today, onSave, onCancel }) {
  const [form, setForm] = useState({ projectId: projects.length === 1 ? projects[0].id : '', firstDay: today, lastDay: today, note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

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

  return (
    <form onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      <div className="field">
        <label htmlFor="booking-project">Project</label>
        <select id="booking-project" className="select select--block" value={form.projectId} onChange={set('projectId')} aria-invalid={errors.projectId ? true : undefined}>
          <option value="">Choose…</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {errors.projectId && <p className="field__error">{errors.projectId}</p>}
      </div>
      <div className="row">
        <Field id="booking-first" label="First day" type="date" min={today} value={form.firstDay} onChange={set('firstDay')} error={errors.firstDay} />
        <Field id="booking-last" label="Last day" type="date" min={form.firstDay} value={form.lastDay} onChange={set('lastDay')} error={errors.lastDay} />
      </div>
      <Field id="booking-note" label="Note" optional value={form.note} onChange={set('note')} error={errors.note} maxLength={200} autoComplete="off" />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save booking</button>
      </div>
    </form>
  );
}

export default function AssetBookings({ assetId }) {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/assets/${assetId}/bookings`), [assetId]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const { bookings, projects, today } = data;

  async function cancel(b) {
    setBusy(true);
    try {
      setData(await api(`/api/v1/assets/bookings/${b.id}`, { method: 'DELETE' }));
      toast(b.firstDay < today ? 'The booking ends today' : 'Booking cancelled');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" aria-label="Bookings">
      <h2 className="card__title">Bookings</h2>
      {bookings.length === 0 && !adding && <p className="muted">Free. Nobody has booked it from today on.</p>}
      {bookings.map((b) => {
        const started = b.firstDay < today;
        return (
          <div key={b.id} className="roster__shift">
            <strong>{b.projectName}</strong>
            <span className="small">{daysText(b)}{b.firstDay <= today && ' · there now'}</span>
            {b.note && <span className="small">{b.note}</span>}
            <span className="muted small">Booked by {b.bookedBy}</span>
            {!(started && b.lastDay === today) && (
              <button type="button" className="link-button small danger-link" disabled={busy} aria-label={`${started ? 'End today' : 'Cancel'}: ${b.projectName}, ${daysText(b)}`} onClick={() => cancel(b)}>
                {started ? 'End today' : 'Cancel booking'}
              </button>
            )}
          </div>
        );
      })}
      {adding && (
        <BookingForm projects={projects} today={today} onCancel={() => setAdding(false)}
          onSave={async (body) => { setData(await api(`/api/v1/assets/${assetId}/bookings`, { method: 'POST', body })); setAdding(false); toast('Booked'); }} />
      )}
      {!adding && projects.length > 0 && <button type="button" className="btn btn--secondary btn--block" onClick={() => setAdding(true)}>+ Book it</button>}
      {projects.length === 0 && <p className="muted small">You need an open project to book it.</p>}
    </section>
  );
}
