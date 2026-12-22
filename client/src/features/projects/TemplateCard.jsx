// Saved templates (1.7): pick one to copy into this project, or save this project's own list as a new one.
// Used for stages and for specifications. Templates load only when opened, so the tab stays quick.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';

// url: where the templates live; applyUrl: copies one into the project; describe: one line about a template
export default function TemplateCard({ projectId, url, applyUrl, canSave, title, text, describe, onApplied }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState(null);
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  async function run(action) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast(err.fields?.name ? `${err.message} ${err.fields.name}.` : err.message);
    } finally {
      setBusy(false);
    }
  }

  function show(items) {
    setTemplates(items);
    setPick(items[0]?.id || '');
    setAsking(false);
  }

  const load = () => {
    setOpen(true);
    run(async () => show((await api(url)).items));
  };
  const apply = () => run(async () => {
    const data = await api(applyUrl, { method: 'POST', body: { templateId: pick } });
    onApplied(data);
    toast(data.added === 0 ? 'This project already has all of these' : text.applied);
    setOpen(false);
  });
  const remove = () => run(async () => {
    show((await api(`${url}/${pick}`, { method: 'DELETE' })).items);
    toast('Template deleted');
  });
  const save = (e) => {
    e.preventDefault();
    run(async () => {
      const saved = name.trim();
      const { items } = await api(url, { method: 'POST', body: { name: saved, projectId } });
      show(items);
      setPick(items.find((t) => t.name === saved).id);
      setName('');
      toast('Saved as a template');
    });
  };

  if (!open) return <button type="button" className="btn btn--secondary btn--block" onClick={load}>{title}</button>;

  const chosen = templates?.find((t) => t.id === pick);
  return (
    <div className="card">
      <h2 className="card__title">{title}</h2>
      {!templates && <p className="muted">{busy ? 'Loading…' : 'The templates did not load. Close this and try again.'}</p>}
      {templates?.length === 0 && <p className="muted">{text.empty}</p>}
      {chosen && (
        <>
          <div className="field">
            <label htmlFor="template-pick">{text.pick}</label>
            <select id="template-pick" className="select select--block" value={chosen.id} onChange={(e) => { setPick(e.target.value); setAsking(false); }}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
          <p className="muted small">{describe(chosen)}</p>
          {asking ? (
            <>
              <p>Delete {chosen.name}? Projects that used it stay the same.</p>
              <button type="button" className="btn btn--primary" disabled={busy} onClick={remove}>Yes, delete</button>{' '}
              <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Keep it</button>
            </>
          ) : (
            <>
              <button type="button" className="btn btn--primary" disabled={busy} onClick={apply}>{text.apply}</button>{' '}
              <button type="button" className="btn btn--link danger-link" onClick={() => setAsking(true)}>Delete template</button>
            </>
          )}
        </>
      )}
      {canSave && (
        <form className="inline-form" onSubmit={save}>
          <input aria-label="Template name" placeholder={text.save} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="btn btn--secondary" disabled={busy || name.trim().length < 2}>Save</button>
        </form>
      )}
      <button type="button" className="btn btn--link" onClick={() => setOpen(false)}>Close</button>
    </div>
  );
}
