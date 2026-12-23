// Report an incident, or change the report while it is open (I3)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { dayBox } from '../time/hours.js';
import { mayNeedRegulator, SEVERITIES } from './incidentText.js';
import RegulatorNote from './RegulatorNote.jsx';

const KEYS = ['title', 'severity', 'happenedOn', 'happenedAt', 'place', 'description', 'injured', 'firstResponse'];
const clock = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

export default function IncidentFormPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => (id ? api(`/api/v1/incidents/${id}`) : api('/api/v1/projects')), [id]);
  return (
    <div className="screen narrow">
      <Link to={id ? `/incidents/${id}` : '/incidents'} className="back-link">‹ {id ? 'Incident' : 'Incidents'}</Link>
      <h1>{id ? 'Change the report' : 'Report an incident'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <IncidentForm incident={data.incident} projects={data.items} />}
    </div>
  );
}

function IncidentForm({ incident, projects }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    projectId: projects?.length === 1 ? projects[0].id : '',
    ...Object.fromEntries(KEYS.map((k) => [k, incident?.[k] ?? ''])),
    ...(!incident && { happenedOn: dayBox(new Date()), happenedAt: clock(new Date()) }),
  }));
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => change(k, e.target.value) });

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const { projectId, ...rest } = form;
    try {
      const res = await api(incident ? `/api/v1/incidents/${incident.id}` : '/api/v1/incidents', { method: incident ? 'PUT' : 'POST', body: incident ? rest : { ...rest, projectId } });
      toast(incident ? 'Saved' : 'Incident reported');
      navigate(`/incidents/${res.incident.id}`, { replace: true });
    } catch (err) {
      if (err.fields) { setErrors(err.fields); setMessage('Please check the fields below.'); } else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        {projects && (
          <div className="field">
            <label htmlFor="projectId">Project</label>
            <select id="projectId" className="select select--block" value={form.projectId} aria-invalid={errors.projectId ? true : undefined} onChange={field('projectId').onChange}>
              <option value="">Choose a project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {errors.projectId && <p className="field__error">{errors.projectId}</p>}
          </div>
        )}
        <Field {...field('title')} label="What happened?" maxLength={120} autoComplete="off" hint="In a few words, for example: Fell from a ladder" />
        <fieldset className="field">
          <legend>How bad was it?</legend>
          <div className="choice-list">
            {SEVERITIES.map(([key, label, text]) => (
              <label key={key} className={form.severity === key ? 'radio-card is-on' : 'radio-card'}>
                <input type="radio" name="severity" value={key} checked={form.severity === key} onChange={() => change('severity', key)} />
                <span>{label}<span className="muted small choice-list__text">{text}</span></span>
              </label>
            ))}
          </div>
          {errors.severity && <p className="field__error">{errors.severity}</p>}
        </fieldset>
        {mayNeedRegulator(form.severity) && <RegulatorNote />}
        <div className="row">
          <Field {...field('happenedOn')} label="Day" type="date" />
          <Field {...field('happenedAt')} label="Time" type="time" />
        </div>
        <Field {...field('place')} label="Where on the site?" optional maxLength={120} autoComplete="off" />
      </section>
      <section className="card">
        <Field {...field('description')} label="Describe it step by step" as="textarea" rows={5} maxLength={4000} />
        <Field {...field('injured')} label="Who was hurt, and how?" optional maxLength={300} autoComplete="off" />
        <Field {...field('firstResponse')} label="What did you do right away?" optional as="textarea" rows={3} maxLength={1000} />
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : incident ? 'Save changes' : 'Report incident'}</button>
      {!incident && <p className="muted small">You can add photos, witnesses and actions on the next screen.</p>}
    </form>
  );
}
