// Stages and jobs (FR-STG-01 to 05, FR-PRG-01 to 03): tick jobs, mark a whole stage complete, add, rename, remove and reorder.
// Each stage also has a camera button for progress photos (C6).
import { useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { uploadProjectFile } from '../../api/upload.js';
import { useToast } from '../../components/Toast.jsx';
import StagePlanner, { plainStages } from './StagePlanner.jsx';
import StageTemplates from './StageTemplates.jsx';

// A small "add" form: one text box and a button
function AddForm({ label, placeholder, onAdd }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true);
    const ok = await onAdd(value.trim());
    setBusy(false);
    if (ok) setValue('');
  }
  return (
    <form className="inline-form" onSubmit={submit}>
      <input aria-label={label} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} maxLength={160} />
      <button className="btn btn--secondary" type="submit" disabled={busy || !value.trim()}>Add</button>
    </form>
  );
}

// Asks once more before removing: the first press turns the button into "Remove?"
function RemoveButton({ label, onRemove, text = 'Remove' }) {
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className="btn btn--link danger-link"
      aria-label={armed ? `Confirm remove ${label}` : `Remove ${label}`}
      onClick={() => (armed ? onRemove() : setArmed(true))}
      onBlur={() => setArmed(false)}
    >
      {armed ? `${text}?` : text}
    </button>
  );
}

// The name of a stage as a small form
function RenameForm({ stage, onSave, onClose }) {
  const [name, setName] = useState(stage.name);
  const submit = async (e) => { e.preventDefault(); if (name.trim() && (await onSave(name.trim()))) onClose(); };
  return (
    <form className="inline-form" onSubmit={submit}>
      <input aria-label={`New name of ${stage.name}`} value={name} autoFocus maxLength={80} onChange={(e) => setName(e.target.value)} />
      <button className="btn btn--secondary" type="submit" disabled={!name.trim()}>Save</button>
      <button className="btn btn--link" type="button" onClick={onClose}>Cancel</button>
    </form>
  );
}

// Opens the phone camera (or file picker on a laptop) and uploads to this stage
function StagePhotoButton({ projectId, stage, onAdded }) {
  const toast = useToast();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  async function onFiles(e) {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    let added = 0;
    for (const file of files) {
      try {
        await uploadProjectFile(projectId, file, { stageId: stage.id });
        added += 1;
      } catch (err) {
        toast(err.message);
      }
    }
    setBusy(false);
    if (added) {
      onAdded(added);
      toast(added === 1 ? `Photo added to ${stage.name}` : `${added} photos added to ${stage.name}`);
    }
  }
  return (
    <>
      <input ref={inputRef} type="file" accept="image/*" capture="environment" multiple hidden onChange={onFiles} data-testid={`stage-photo-${stage.id}`} />
      <button type="button" className="btn btn--secondary stage__photo" disabled={busy} onClick={() => inputRef.current.click()}>
        {busy ? 'Uploading…' : '📷 Add photo'}
      </button>
    </>
  );
}

// Adds a trade's stages to a project that already exists, after the person changed the list
function ImportStages({ projectId, taken, hasStages, onImported }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [stages, setStages] = useState([]);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (stages.some((s) => !s.name.trim())) return toast('One of the stages has no name yet.');
    setBusy(true);
    try {
      onImported(await api(`/api/v1/projects/${projectId}/stages/import`, { method: 'POST', body: { stages: plainStages(stages) } }));
      toast('Stages added');
      setStages([]);
      setOpen(false);
    } catch (err) {
      toast(Object.values(err.fields || {})[0] || err.message);
    } finally {
      setBusy(false);
    }
  }
  if (!open) return <button type="button" className={`btn btn--${hasStages ? 'secondary' : 'primary'} btn--block`} onClick={() => setOpen(true)}>Use a trade template</button>;
  return (
    <section className="card">
      <h2 className="card__title">Use a trade template</h2>
      <StagePlanner stages={stages} onChange={setStages} taken={taken} />
      <button type="button" className="btn btn--primary" disabled={busy || !stages.length} onClick={save}>{busy ? 'Adding…' : 'Add these stages'}</button>{' '}
      <button type="button" className="btn btn--link" onClick={() => setOpen(false)}>Cancel</button>
    </section>
  );
}

// A long list is easier to read closed: then only the stage that is being worked on is open
const MANY_JOBS = 30;
function closedAtStart(stages) {
  if (stages.reduce((n, s) => n + s.jobs.length, 0) <= MANY_JOBS) return new Set();
  const current = stages.find((s) => s.jobsDone < s.jobsTotal);
  return new Set(stages.filter((s) => s !== current).map((s) => s.id));
}

export default function StagesTab({ data, onChange, onShowPhotos }) {
  const toast = useToast();
  const { stages, permissions } = data;
  const projectId = data.project.id;
  const [closed, setClosed] = useState(() => closedAtStart(stages));
  const [busyJob, setBusyJob] = useState(null);
  const [renaming, setRenaming] = useState(null);

  // Every change returns the whole project, so the % and health update at once
  async function call(path, method, body) {
    try {
      onChange(await api(path, { method, body }));
      return true;
    } catch (err) {
      toast(err.message);
      return false;
    }
  }

  async function toggle(job) {
    setBusyJob(job.id);
    await call(`/api/v1/jobs/${job.id}/done`, job.isDone ? 'DELETE' : 'PUT');
    setBusyJob(null);
  }

  function move(index, by) {
    const ids = stages.map((s) => s.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + by, 0, id);
    call(`/api/v1/projects/${projectId}/stages/order`, 'PUT', { ids });
  }

  const flip = (id) => setClosed((s) => {
    const next = new Set(s);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  return (
    <div>
      {stages.length === 0 && (
        <div className="card empty">
          <strong>No stages yet</strong>
          <p className="muted">{permissions.canEdit ? 'Add stages like Site preparation, Slab and Frame, then add the jobs in each one.' : 'Stages will show here once they are added.'}</p>
        </div>
      )}

      <ol className="stages">
        {stages.map((s, i) => (
          <li key={s.id} className="stage card">
            <div className="stage__head">
              <button type="button" className="stage__toggle" aria-expanded={!closed.has(s.id)} onClick={() => flip(s.id)}>
                <span className="stage__name">{s.name}</span>
                <span className="muted small">{s.jobsDone} of {s.jobsTotal} jobs · {s.progressPct}%</span>
              </button>
              {s.photoCount > 0 && onShowPhotos && (
                <button type="button" className="btn btn--link small" onClick={() => onShowPhotos(s.id)}>
                  {s.photoCount === 1 ? '1 photo' : `${s.photoCount} photos`}
                </button>
              )}
              {permissions.canEdit && (
                <div className="stage__tools">
                  <button type="button" className="icon-btn" aria-label={`Move ${s.name} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="icon-btn" aria-label={`Move ${s.name} down`} disabled={i === stages.length - 1} onClick={() => move(i, 1)}>↓</button>
                </div>
              )}
            </div>
            <div className="mini-bar" aria-hidden="true"><div style={{ width: `${s.progressPct}%` }} /></div>

            {!closed.has(s.id) && (
              <>
                {renaming === s.id && <RenameForm stage={s} onSave={(name) => call(`/api/v1/stages/${s.id}`, 'PATCH', { name })} onClose={() => setRenaming(null)} />}
                {permissions.canEdit && renaming !== s.id && (
                  <div className="stage__foot">
                    {s.jobsDone < s.jobsTotal && <button type="button" className="btn btn--secondary" aria-label={`Mark ${s.name} complete`} onClick={() => call(`/api/v1/stages/${s.id}/done`, 'PUT')}>Mark stage complete</button>}
                    <button type="button" className="btn btn--link" aria-label={`Rename ${s.name}`} onClick={() => setRenaming(s.id)}>Rename</button>
                  </div>
                )}
                <ul className="jobs">
                  {s.jobs.map((j) => (
                    <li key={j.id} className={`job${j.isDone ? ' is-done' : ''}`}>
                      <label className="job__check">
                        <input
                          type="checkbox"
                          checked={j.isDone}
                          disabled={!permissions.canEdit || busyJob === j.id}
                          onChange={() => toggle(j)}
                        />
                        <span>{j.title}</span>
                      </label>
                      {j.isDone && j.doneBy && <span className="muted small job__by">{j.doneBy}</span>}
                      {permissions.canEdit && <RemoveButton label={j.title} onRemove={() => call(`/api/v1/jobs/${j.id}`, 'DELETE')} />}
                    </li>
                  ))}
                  {s.jobs.length === 0 && <li className="muted small">No jobs in this stage yet.</li>}
                </ul>
                {permissions.canAddPhotos && (
                  <div className="stage__foot">
                    <StagePhotoButton
                      projectId={projectId}
                      stage={s}
                      onAdded={(n) => onChange({ ...data, stages: stages.map((x) => (x.id === s.id ? { ...x, photoCount: (x.photoCount || 0) + n } : x)) })}
                    />
                  </div>
                )}
                {permissions.canEdit && (
                  <div className="stage__foot">
                    <AddForm label={`New job in ${s.name}`} placeholder="Add a job, like Pour the slab" onAdd={(title) => call(`/api/v1/stages/${s.id}/jobs`, 'POST', { title })} />
                    <RemoveButton text="Remove stage" label={`stage ${s.name}`} onRemove={() => call(`/api/v1/stages/${s.id}`, 'DELETE')} />
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ol>

      {permissions.canManage && permissions.canEdit && (
        <ImportStages projectId={projectId} taken={stages.map((s) => s.name)} hasStages={stages.length > 0} onImported={(next) => { setClosed(closedAtStart(next.stages)); onChange(next); }} />
      )}
      {permissions.canManage && permissions.canEdit && <StageTemplates projectId={projectId} hasStages={stages.length > 0} onApplied={onChange} />}

      {permissions.canEdit && (
        <div className="card">
          <h2 className="card__title">Add a stage</h2>
          <AddForm label="New stage name" placeholder="Stage name, like Frame" onAdd={async (name) => {
            const ok = await call(`/api/v1/projects/${projectId}/stages`, 'POST', { name });
            return ok;
          }} />
        </div>
      )}
    </div>
  );
}
