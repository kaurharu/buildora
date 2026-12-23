// Choosing stages before they are saved: start from a template, then take out, rename, add or move stages and jobs.
// Used on New project and on the Stages tab of a project that already exists.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';

let lastKey = 0;
const withKey = (stage) => ({ ...stage, key: (lastKey += 1) });
const count = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
// What the API gets: only the names, in order
export const plainStages = (stages) => stages.map(({ name, jobs }) => ({ name: name.trim(), jobs }));

// Several trades have a stage called Preparation: the second one gets its trade in front
function named(stages, template, taken) {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  return stages.map((s) => (used.has(s.name.toLowerCase()) ? { ...s, name: `${template}: ${s.name}`.slice(0, 80) } : s));
}

// One text box that adds something. Not a form, because it sits inside the form of a new project.
function AddLine({ label, placeholder, max, onAdd }) {
  const [value, setValue] = useState('');
  const add = () => {
    if (!value.trim()) return;
    onAdd(value.trim());
    setValue('');
  };
  return (
    <div className="inline-form">
      <input aria-label={label} placeholder={placeholder} value={value} maxLength={max} onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      <button type="button" className="btn btn--secondary" disabled={!value.trim()} onClick={add}>Add</button>
    </div>
  );
}

function PlannedStage({ stage, isFirst, isLast, onChange, onMove, onRemove }) {
  const [open, setOpen] = useState(false);
  const { name, jobs } = stage;
  return (
    <li className="card plan-stage">
      <div className="stage__head">
        <button type="button" className="stage__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="stage__name">{name || 'No name yet'}</span>
          <span className="muted small">{count(jobs.length, 'job')} · {open ? 'Close' : 'Change'}</span>
        </button>
        <div className="stage__tools">
          <button type="button" className="icon-btn" aria-label={`Move ${name} up`} disabled={isFirst} onClick={() => onMove(-1)}>↑</button>
          <button type="button" className="icon-btn" aria-label={`Move ${name} down`} disabled={isLast} onClick={() => onMove(1)}>↓</button>
          <button type="button" className="icon-btn danger-link" aria-label={`Remove stage ${name}`} onClick={onRemove}>✕</button>
        </div>
      </div>
      {open && (
        <>
          <div className="field">
            <label htmlFor={`stage-${stage.key}`}>Stage name</label>
            <input id={`stage-${stage.key}`} value={name} maxLength={80} onChange={(e) => onChange({ ...stage, name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }} />
          </div>
          <ul className="jobs">
            {jobs.map((job, i) => (
              <li key={`${job}:${i}`} className="job">
                <span className="plan-stage__job">{job}</span>
                <button type="button" className="btn btn--link danger-link" aria-label={`Remove ${job}`} onClick={() => onChange({ ...stage, jobs: jobs.filter((_, x) => x !== i) })}>Remove</button>
              </li>
            ))}
          </ul>
          <AddLine label={`New job in ${name}`} placeholder="Add a job" max={160} onAdd={(job) => onChange({ ...stage, jobs: [...jobs, job] })} />
        </>
      )}
    </li>
  );
}

// stages: the list so far; taken: names of the stages the project already has
export default function StagePlanner({ stages, onChange, taken = [] }) {
  const { data, error } = useLoad(() => api('/api/v1/stage-templates'), []);
  const [chosen, setChosen] = useState(null);

  const builtIn = (data?.builtIn ?? []).map((t) => ({ ...t, id: t.key }));
  const groups = [
    ['Your trades', builtIn.filter((t) => t.isMyTrade)],
    ['Your saved templates', data?.items ?? []],
    ['All trades', builtIn.filter((t) => !t.isMyTrade)],
  ].filter(([, list]) => list.length);
  const all = groups.flatMap(([, list]) => list);
  const template = all.find((t) => t.id === chosen) ?? all[0]; // their own trade comes first

  const replace = (i, stage) => onChange(stages.map((s, x) => (x === i ? stage : s)));
  const move = (i, by) => {
    const next = [...stages];
    next.splice(i + by, 0, ...next.splice(i, 1));
    onChange(next);
  };
  const names = [...taken, ...stages.map((s) => s.name)];
  const jobs = stages.reduce((n, s) => n + s.jobs.length, 0);

  return (
    <div>
      {error && <p className="field__error">The templates did not load. You can still add stages by hand.</p>}
      {template && (
        <div className="field">
          <label htmlFor="stage-template">Template</label>
          <div className="plan-pick">
            <select id="stage-template" className="select" value={template.id} onChange={(e) => setChosen(e.target.value)}>
              {groups.map(([label, list]) => <optgroup key={label} label={label}>{list.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}
            </select>
            <button type="button" className="btn btn--secondary" onClick={() => onChange([...stages, ...named(template.stages, template.name, names).map(withKey)])}>Use this template</button>
          </div>
          <p className="field__hint">{template.stages.map((s) => s.name).join(' → ')}</p>
        </div>
      )}
      {stages.length > 0 && (
        <>
          <p><strong>{count(stages.length, 'stage')}, {count(jobs, 'job')}.</strong> Take out what you do not need, or add your own.{' '}
            <button type="button" className="link-button" onClick={() => onChange([])}>Clear all</button></p>
          <ol className="stages">
            {stages.map((s, i) => (
              <PlannedStage key={s.key} stage={s} isFirst={i === 0} isLast={i === stages.length - 1}
                onChange={(stage) => replace(i, stage)} onMove={(by) => move(i, by)} onRemove={() => onChange(stages.filter((x) => x !== s))} />
            ))}
          </ol>
        </>
      )}
      <AddLine label="New stage" placeholder="Add your own stage" max={80} onAdd={(name) => onChange([...stages, withKey({ name, jobs: [] })])} />
    </div>
  );
}
