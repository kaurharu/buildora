// Start a toolbox talk, or change its text before anyone signed (I2)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { dayBox } from '../time/hours.js';

export default function TalkFormPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => (id ? api(`/api/v1/toolbox-talks/${id}`) : api('/api/v1/projects')), [id]);
  return (
    <div className="screen narrow">
      <Link to={id ? `/toolbox-talks/${id}` : '/toolbox-talks'} className="back-link">‹ {id ? 'Toolbox talk' : 'Toolbox talks'}</Link>
      <h1>{id ? 'Change toolbox talk' : 'New toolbox talk'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <TalkForm talk={data.talk} projects={data.items?.filter((p) => p.status !== 'closed')} />}
    </div>
  );
}

function TalkForm({ talk, projects }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ projectId: projects?.length === 1 ? projects[0].id : '', heldOn: talk?.heldOn ?? dayBox(new Date()), topic: talk?.topic ?? '', notes: talk?.notes ?? '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const { projectId, ...rest } = form;
    try {
      const res = await api(talk ? `/api/v1/toolbox-talks/${talk.id}` : '/api/v1/toolbox-talks', { method: talk ? 'PUT' : 'POST', body: talk ? rest : { ...rest, projectId } });
      navigate(`/toolbox-talks/${res.talk.id}`, { replace: true });
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={save} noValidate>
      <ErrorBox title={message} />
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
      <Field {...field('heldOn')} label="Day of the talk" type="date" />
      <Field {...field('topic')} label="Topic" maxLength={120} autoComplete="off" hint="For example: Working in the heat" />
      <Field {...field('notes')} label="What did you talk about?" optional as="textarea" rows={5} maxLength={4000} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : talk ? 'Save changes' : 'Next: signatures'}</button>
    </form>
  );
}
