// The timeline of a project (1.10): bars to drag, what waits for what, and the stages that decide the last day
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { formatDay } from '../projects/labels.js';
import GanttChart from './GanttChart.jsx';
import { daysBetween, daysText } from './days.js';

const ZOOMS = [['Days', 26], ['Weeks', 9], ['Months', 3]];

function StageForm({ stage, stages, start, canEdit, busy, onPlan }) {
  const [form, setForm] = useState({ startsOn: stage.startsOn ?? start, endsOn: stage.endsOn ?? start, afterIds: stage.afterIds });
  const [errors, setErrors] = useState({});
  const field = (k) => ({ id: k, value: form[k], error: errors[k], disabled: !canEdit, onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const toggle = (id) => setForm((f) => ({ ...f, afterIds: f.afterIds.includes(id) ? f.afterIds.filter((i) => i !== id) : [...f.afterIds, id] }));
  const others = stages.filter((s) => s.id !== stage.id);
  return (
    <form className="card" aria-label={`Plan ${stage.name}`} onSubmit={(e) => { e.preventDefault(); setErrors({}); onPlan(stage, form, setErrors); }} noValidate>
      <h2 className="card__title">{stage.name}</h2>
      {stage.startsOn && (
        <p className="muted">
          {daysText(daysBetween(stage.startsOn, stage.endsOn) + 1)}, {stage.progressPct}% done. {stage.spareDays === 0
            ? <strong className="warn-text">Critical: one day later here makes the whole project one day later.</strong>
            : `It can end ${daysText(stage.spareDays)} later before the last day of the project moves.`}
        </p>
      )}
      <div className="row">
        <Field {...field('startsOn')} label="First day" type="date" />
        <Field {...field('endsOn')} label="Last day" type="date" />
      </div>
      {others.length > 0 && (
        <fieldset className="field">
          <legend className="field-title">Can only start after</legend>
          {others.map((s) => (
            <label key={s.id} className="check"><input type="checkbox" disabled={!canEdit} checked={form.afterIds.includes(s.id)} onChange={() => toggle(s.id)} /> {s.name}</label>
          ))}
          {errors.afterIds && <p className="field__error">{errors.afterIds}</p>}
        </fieldset>
      )}
      {canEdit && <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>}
    </form>
  );
}

export default function TimelinePage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/schedule/projects/${id}`), [id]);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = <Link to={`/projects/${id}`} className="back-link">‹ {data?.project.name ?? 'Project'}</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  const { project, stages, finish, canEdit } = data;
  const stage = stages.find((s) => s.id === selected);
  const unplanned = stages.filter((s) => !s.startsOn);
  const late = finish ? daysBetween(project.targetEndDate, finish) : 0;

  async function send(path, options, done, setErrors) {
    setBusy(true);
    setMessage(null);
    try {
      const plan = await api(`/api/v1/schedule/${path}`, options);
      setData(plan);
      toast(done(plan));
    } catch (err) {
      if (err.fields && setErrors) setErrors(err.fields);
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  const plan = (s, body, setErrors) => send(`stages/${s.id}`, { method: 'PUT', body }, ({ movedOthers, heldBack }) => [
    heldBack ? `${s.name} has to wait, so it starts later` : 'Saved',
    movedOthers > 0 && `${movedOthers} later ${movedOthers === 1 ? 'stage' : 'stages'} moved too`,
  ].filter(Boolean).join('. '), setErrors);

  return (
    <div className="screen">
      {back}
      <h1>Timeline</h1>
      <ErrorBox title={message} />
      {stages.length === 0 && <div className="card empty"><strong>No stages yet</strong><p className="muted">Add the stages of this project first. Then you can plan them here.</p></div>}
      {finish && (
        <p className={late > 0 ? 'warn-text' : 'muted'}>
          The plan ends on {formatDay(finish)}{late > 0 ? `, ${daysText(late)} after the target of ${formatDay(project.targetEndDate)}.` : late < 0 ? `, ${daysText(-late)} before the target.` : ', exactly on the target.'}
        </p>
      )}
      {stages.length > 0 && !finish && (
        <div className="card empty">
          <strong>No plan yet</strong>
          <p className="muted">Buildora can put your stages one after the other, from {formatDay(project.startDate)} to {formatDay(project.targetEndDate)}. You change it after that.</p>
          {canEdit && <button type="button" className="btn btn--primary" disabled={busy} onClick={() => send(`projects/${id}/first-plan`, { method: 'POST' }, () => 'First plan made')}>Make a first plan</button>}
        </div>
      )}
      {finish && (
        <>
          <div className="filters" role="group" aria-label="Zoom">
            {ZOOMS.map(([label], i) => <button key={label} type="button" className={`filter${zoom === i ? ' is-active' : ''}`} aria-pressed={zoom === i} onClick={() => setZoom(i)}>{label}</button>)}
          </div>
          <GanttChart data={data} dayWidth={ZOOMS[zoom][1]} selected={selected} busy={busy} onSelect={setSelected} onPlan={plan} />
          <p className="muted small gantt-key">
            <span><i className="gantt-key__box is-critical" /> Critical</span><span><i className="gantt-key__box" /> Has spare days</span>
            <span><i className="gantt-key__line gantt-key__line--today" /> Today</span><span><i className="gantt-key__line" /> Target end</span>
          </p>
          {canEdit && <p className="muted small">Drag a bar to move it, or its right end to make it longer. Click a bar to see its days.</p>}
        </>
      )}
      {finish && unplanned.length > 0 && (
        <section className="card">
          <h2 className="card__title">Not planned yet</h2>
          <div className="filters">{unplanned.map((s) => <button key={s.id} type="button" className="filter" onClick={() => setSelected(s.id)}>{s.name}</button>)}</div>
        </section>
      )}
      {stage && <StageForm key={`${stage.id}${stage.startsOn}${stage.endsOn}${stage.afterIds}`} stage={stage} stages={stages} start={finish ?? project.startDate} canEdit={canEdit} busy={busy} onPlan={plan} />}
    </div>
  );
}
