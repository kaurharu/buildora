// Write in the site diary, by typing or by speaking (1.24)
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useDictation } from '../../hooks/useDictation.js';
import { useLoad } from '../../hooks/useLoad.js';
import { dayBox } from '../time/hours.js';
import { WEATHER } from './diaryText.js';

const MAX = 8000;

function DiaryForm({ entry, projects, project }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    projectId: projects?.length === 1 ? projects[0].id : project, day: entry?.day ?? dayBox(new Date()), weather: entry?.weather ?? '', hoursLost: entry?.hoursLost ?? '', notes: entry?.notes ?? '',
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => change(k, e.target.value) });

  // Spoken words come after what was already there
  const before = useRef('');
  const voice = useDictation((said) => change('notes', (before.current + said).slice(0, MAX)));
  function speak() {
    before.current = form.notes.trim() ? `${form.notes.trimEnd()} ` : '';
    voice.start();
  }

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const { projectId, ...rest } = form;
    try {
      const res = await api(entry ? `/api/v1/diary/${entry.id}` : '/api/v1/diary', { method: entry ? 'PUT' : 'POST', body: entry ? rest : { ...rest, projectId } });
      navigate(`/diary/${res.entry.id}`, { replace: true });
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
      <Field {...field('day')} label="Day" type="date" />
      <div className="row">
        <div className="field">
          <label htmlFor="weather">Weather <span className="muted">(optional)</span></label>
          <select id="weather" className="select select--block" value={form.weather} onChange={field('weather').onChange}>
            <option value="">Choose…</option>
            {Object.entries(WEATHER).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <Field {...field('hoursLost')} label="Hours lost" optional inputMode="decimal" placeholder="0" autoComplete="off" />
      </div>
      <Field {...field('notes')} label="What happened?" as="textarea" rows={8} maxLength={MAX} readOnly={voice.listening} placeholder="Work done, deliveries, visitors, problems" />
      {voice.supported ? (
        <div className="field">
          <button type="button" className={`btn btn--secondary btn--block${voice.listening ? ' is-listening' : ''}`} aria-pressed={voice.listening} onClick={voice.listening ? voice.stop : speak}>
            {voice.listening ? '⏹ Stop, I am listening…' : '🎤 Speak instead of typing'}
          </button>
          {voice.error && <p className="field__error" role="alert">{voice.error}</p>}
          <p className="field__hint">Your browser turns your voice into text. It may send the sound to its maker, such as Google or Apple. Buildora only saves the text.</p>
        </div>
      ) : <p className="field__hint">This browser can&apos;t turn speech into text here. On a phone, use the microphone key of your keyboard.</p>}
      <button type="submit" className="btn btn--primary btn--block" disabled={busy || voice.listening}>{busy ? 'Saving…' : entry ? 'Save changes' : 'Save'}</button>
    </form>
  );
}

export default function DiaryFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { data, error } = useLoad(() => api(id ? `/api/v1/diary/${id}` : '/api/v1/projects'), [id]);
  return (
    <div className="screen narrow">
      <Link to={id ? `/diary/${id}` : '/diary'} className="back-link">‹ {id ? 'Back' : 'Site diary'}</Link>
      <h1>{id ? 'Change entry' : 'Write in the diary'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <DiaryForm entry={data.entry} projects={data.items?.filter((p) => p.status !== 'closed')} project={params.get('project') || ''} />}
    </div>
  );
}
