// Saved stage lists (1.7, FR-STG-04): reuse your usual stages and jobs on a new project.
// Templates load only when opened, so the Stages tab stays quick.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';

export default function StageTemplates({ projectId, hasStages, onApplied }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState(null);
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function show() {
    setOpen(true);
    try {
      const { items } = await api('/api/v1/stage-templates');
      setTemplates(items);
      setPick(items[0]?.id || '');
    } catch (err) {
      toast(err.message);
    }
  }

  async function apply() {
    setBusy(true);
    try {
      onApplied(await api(`/api/v1/projects/${projectId}/apply-template`, { method: 'POST', body: { templateId: pick } }));
      toast('Template stages added');
      setOpen(false);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { items } = await api('/api/v1/stage-templates', { method: 'POST', body: { name: name.trim(), projectId } });
      setTemplates(items);
      setName('');
      toast('Saved as a template');
    } catch (err) {
      toast(err.fields?.name ? `${err.message} ${err.fields.name}.` : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return <button type="button" className="btn btn--secondary btn--block" onClick={show}>Stage templates</button>;
  }

  const chosen = templates?.find((t) => t.id === pick);
  return (
    <div className="card">
      <h2 className="card__title">Stage templates</h2>
      {!templates && <p className="muted">Loading…</p>}
      {templates && templates.length === 0 && <p className="muted">No templates yet. Set up stages once, then save them here to reuse.</p>}
      {templates && templates.length > 0 && (
        <>
          <div className="field">
            <label htmlFor="template-pick">Add stages from a template</label>
            <select id="template-pick" className="select select--block" value={pick} onChange={(e) => setPick(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          {chosen && <p className="muted small">{chosen.stages.map((s) => `${s.name} (${s.jobs.length})`).join(' → ')}</p>}
          <button type="button" className="btn btn--primary" disabled={!pick || busy} onClick={apply}>Add these stages</button>
        </>
      )}
      {hasStages && (
        <form className="inline-form" onSubmit={save}>
          <input aria-label="Template name" placeholder="Save these stages as, for example Single storey" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn--secondary" disabled={busy || name.trim().length < 2}>Save</button>
        </form>
      )}
      <button type="button" className="btn btn--link" onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}
