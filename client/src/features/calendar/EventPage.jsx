// Add, change or delete an own event, such as an inspection (K6)
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';

const calendarAt = (day) => (day ? `/calendar?month=${day.slice(0, 7)}&day=${day}` : '/calendar');

function EventForm({ id, start, projects }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function run(method, body, done) {
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await api(`/api/v1/calendar/events${id ? `/${id}` : ''}`, { method, body });
      toast(done);
      navigate(calendarAt(form.day), { replace: true });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); run(id ? 'PUT' : 'POST', form, 'Saved'); }} noValidate>
      <ErrorBox title={message} />
      <Field {...field('title')} label="Title" maxLength={120} autoComplete="off" placeholder="For example Slab inspection" />
      <div className="row">
        <Field {...field('day')} label="Day" type="date" />
        <Field {...field('startTime')} label="Time" optional type="time" />
      </div>
      <div className="field">
        <label htmlFor="projectId">Project <span className="muted">(optional)</span></label>
        <select {...{ id: 'projectId', value: form.projectId, onChange: field('projectId').onChange }} className="select select--block">
          <option value="">None</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {errors.projectId && <p className="field__error">{errors.projectId}</p>}
      </div>
      <Field {...field('notes')} label="Notes" optional as="textarea" rows={3} maxLength={1000} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'One moment…' : 'Save'}</button>
      {id && <button type="button" className="btn btn--danger btn--block" disabled={busy} onClick={() => run('DELETE', undefined, 'Deleted')}>Delete event</button>}
    </form>
  );
}

export default function EventPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data, error } = useLoad(async () => {
    const [{ items }, old] = await Promise.all([api('/api/v1/projects'), id && api(`/api/v1/calendar/events/${id}`)]);
    return { projects: items, event: old?.event };
  }, [id]);
  const event = data?.event;
  const start = { title: event?.title ?? '', day: event?.day ?? params.get('day') ?? '', startTime: event?.startTime ?? '', projectId: event?.projectId ?? '', notes: event?.notes ?? '' };
  return (
    <div className="screen narrow">
      <Link to={calendarAt(start.day)} className="back-link">‹ Calendar</Link>
      <h1>{id ? 'Event' : 'Add event'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <EventForm id={id} start={start} projects={data.projects.filter((p) => p.status !== 'closed' || p.id === start.projectId)} />}
    </div>
  );
}
