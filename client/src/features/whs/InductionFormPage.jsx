// The office writes or changes the induction of a project (I4)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';

// A start for a new one, so nobody begins with an empty page. The office changes it for the site.
const START = [
  'Sign in at the site office before you start, and sign out when you leave.',
  'Always wear a hard hat, safety boots and a high-visibility vest.',
  'No alcohol or drugs on site.',
  'Tell the supervisor right away about every accident, near miss or danger you see.',
];

export default function InductionFormPage() {
  const { projectId } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/inductions/${projectId}`), [projectId]);
  return (
    <div className="screen narrow">
      <Link to={`/inductions/${projectId}`} className="back-link">‹ {data?.projectName ?? 'Induction'}</Link>
      <h1>{data?.induction ? 'Change the induction' : 'Write the induction'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && <InductionForm projectId={projectId} start={data.induction} />}
    </div>
  );
}

function InductionForm({ projectId, start }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [points, setPoints] = useState(start?.points ?? START);
  const [emergency, setEmergency] = useState(start?.emergency ?? '');
  const [validMonths, setValidMonths] = useState(start?.validMonths ?? 12);
  const [everyoneAgain, setEveryoneAgain] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    const filled = points.filter((p) => p.trim()); // an empty rule is not sent
    try {
      await api(`/api/v1/inductions/${projectId}`, { method: 'PUT', body: { points: filled, emergency, validMonths, version: start?.version ?? 0, everyoneAgain } });
      toast('Induction saved');
      navigate(`/inductions/${projectId}`, { replace: true });
    } catch (err) {
      if (err.fields) { setErrors(err.fields); setPoints(filled.length ? filled : ['']); setMessage(err.fields.points ?? 'Please check the fields below.'); } else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <h2 className="card__title">Rules of this site</h2>
        {points.map((text, i) => (
          <div key={i}>
            <Field id={`point-${i}`} label={`Rule ${i + 1}`} as="textarea" rows={2} maxLength={500} value={text} error={errors[`points.${i}`]} onChange={(e) => setPoints(points.map((p, n) => (n === i ? e.target.value : p)))} />
            {points.length > 1 && <button type="button" className="link-button small" aria-label={`Remove rule ${i + 1}`} onClick={() => { setErrors({}); setPoints(points.filter((p, n) => n !== i)); }}>Remove</button>}
          </div>
        ))}
        {points.length < 30 && <button type="button" className="btn btn--secondary btn--block" onClick={() => setPoints([...points, ''])}>+ Add a rule</button>}
      </section>
      <section className="card">
        <Field id="emergency" label="In an emergency" as="textarea" rows={4} maxLength={1000} value={emergency} error={errors.emergency} hint="The meeting point, where the first aid kit is, and who to call" onChange={(e) => setEmergency(e.target.value)} />
        <div className="field">
          <label htmlFor="validMonths">How long does it count?</label>
          <select id="validMonths" className="select select--block" value={validMonths} onChange={(e) => setValidMonths(Number(e.target.value))}>
            {[3, 6, 12, 24].map((n) => <option key={n} value={n}>{n} months</option>)}
          </select>
          {errors.validMonths && <p className="field__error">{errors.validMonths}</p>}
        </div>
        {start && <label className="check"><input type="checkbox" checked={everyoneAgain} onChange={(e) => setEveryoneAgain(e.target.checked)} /> Everyone has to do it again, because something important changed</label>}
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save induction'}</button>
      <p className="muted small">The team of the project gets a notification to read and sign it.</p>
    </form>
  );
}
