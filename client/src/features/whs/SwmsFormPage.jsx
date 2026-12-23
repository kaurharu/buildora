// Write a SWMS, change its draft, or start the next revision from the current text (I1)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { dayBox } from '../time/hours.js';

const inOneYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return dayBox(d); };
const EMPTY = { task: '', hazards: '', controls: '' };

export default function SwmsFormPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => Promise.all([id ? api(`/api/v1/swms/${id}`) : null, id ? null : api('/api/v1/trade-categories')]), [id]);
  const swms = data?.[0]?.swms;
  const next = swms && !swms.draft; // a new revision
  return (
    <div className="screen narrow">
      <Link to={id ? `/swms/${id}` : '/swms'} className="back-link">‹ {id ? 'SWMS' : 'SWMS library'}</Link>
      <h1>{!id ? 'New SWMS' : next ? 'New revision' : 'Change the draft'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {next && swms.current?.files.length > 0 && <div className="info-box">The files of the last revision are not copied. Add the new ones after you save.</div>}
      {data && <SwmsForm id={id} start={swms?.draft ?? swms?.current} isNext={Boolean(next)} number={swms?.draft?.number ?? 1} trades={data[1]?.items} />}
    </div>
  );
}

function SwmsForm({ id, start, isNext, number, trades }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    tradeId: '', title: start?.title ?? '', gear: start?.gear ?? '', changeNote: isNext ? '' : start?.changeNote ?? '',
    reviewOn: isNext || !start ? inOneYear() : start.reviewOn, steps: start?.steps ?? [EMPTY],
  });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => change(k, e.target.value) });
  const setStep = (i, k, value) => change('steps', form.steps.map((s, n) => (n === i ? { ...s, [k]: value } : s)));
  const stepField = (i, k) => ({ id: `${k}-${i}`, value: form.steps[i][k], error: errors[`steps.${i}.${k}`], onChange: (e) => setStep(i, k, e.target.value) });

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    // A step that was left completely empty is not sent
    const { tradeId, ...rest } = { ...form, steps: form.steps.filter((s) => s.task.trim() || s.hazards.trim() || s.controls.trim()) };
    try {
      const { swms } = await api(id ? `/api/v1/swms/${id}/draft` : '/api/v1/swms', { method: id ? 'PUT' : 'POST', body: id ? rest : { ...rest, tradeId } });
      toast('Draft saved');
      navigate(`/swms/${swms.id}`, { replace: true });
    } catch (err) {
      if (err.fields) { setErrors(err.fields); setForm((f) => ({ ...f, steps: rest.steps })); setMessage('Please check the fields below.'); } else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <Field {...field('title')} label="Name" maxLength={120} autoComplete="off" hint="For example: Painting at heights" />
        {!id && (
          <div className="field">
            <label htmlFor="tradeId">Trade</label>
            <select id="tradeId" className="select select--block" value={form.tradeId} aria-invalid={errors.tradeId ? true : undefined} onChange={field('tradeId').onChange}>
              <option value="">Choose a trade</option>
              {trades.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {errors.tradeId && <p className="field__error">{errors.tradeId}</p>}
          </div>
        )}
        {(isNext || number > 1) && <Field {...field('changeNote')} label="What is new in this revision?" maxLength={500} autoComplete="off" />}
        <Field {...field('reviewOn')} label="Look at it again by" type="date" hint="After this day the SWMS needs a review" />
      </section>
      {form.steps.map((s, i) => (
        <section key={i} className="card">
          <h2 className="card__title">Step {i + 1}</h2>
          <Field {...stepField(i, 'task')} label="What does the worker do?" maxLength={300} autoComplete="off" />
          <Field {...stepField(i, 'hazards')} label="What can go wrong?" as="textarea" rows={2} maxLength={1000} />
          <Field {...stepField(i, 'controls')} label="How to work safely?" as="textarea" rows={3} maxLength={1000} />
          {form.steps.length > 1 && <button type="button" className="link-button small" aria-label={`Remove step ${i + 1}`} onClick={() => { setErrors({}); change('steps', form.steps.filter((x, n) => n !== i)); }}>Remove step</button>}
        </section>
      ))}
      {form.steps.length < 30 && <button type="button" className="btn btn--secondary btn--block" onClick={() => change('steps', [...form.steps, EMPTY])}>+ Add a step</button>}
      <section className="card"><Field {...field('gear')} label="Safety gear" optional maxLength={500} autoComplete="off" hint="For example: Helmet, harness, safety glasses" /></section>
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
      <p className="muted small">You can add a file, for example a PDF, after you save. Nobody else sees the draft.</p>
    </form>
  );
}
