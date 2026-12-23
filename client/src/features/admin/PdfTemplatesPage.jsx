// Brochure and portfolio templates (J3): colours and fixed words, live for every business without a new release
import { useState } from 'react';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

const URL_BASE = '/api/v1/admin/pdf-templates';
const KINDS = { brochure: 'Brochure', portfolio: 'Portfolio' };
const COLOURS = [['main', 'Main colour (white text sits on it)'], ['accent', 'Accent: lines and marks'], ['highlight', 'Highlight: small headings on the main colour'], ['paper', 'Background of light boxes']];
const WORDS = {
  brochure: [['about', 'Heading above the story'], ['features', 'Heading above the points'], ['contactTitle', 'Heading above the contact details'], ['contactText', 'Sentence next to the contact details']],
  portfolio: [['title', 'Title on the cover'], ['about', 'Heading above the business text'], ['list', 'Heading above the list of projects'], ['contactTitle', 'Heading above the contact details'], ['contactText', 'Sentence next to the contact details']],
};

function TemplateForm({ template, onDone, onCancel }) {
  const [form, setForm] = useState({ kind: template.kind, name: template.name, colours: template.colours, words: template.words });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const setIn = (group, k, v) => setForm((f) => ({ ...f, [group]: { ...f[group], [k]: v } }));

  async function run(action) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }
  const save = (e) => {
    e.preventDefault();
    return run(async () => onDone(await api(template.id ? `${URL_BASE}/${template.id}` : URL_BASE, { method: template.id ? 'PUT' : 'POST', body: form })));
  };
  const preview = () => run(async () => {
    await downloadFile(`${URL_BASE}/preview`, `Preview ${form.name}.pdf`, { method: 'POST', body: form });
    setBusy(false);
  });

  return (
    <form className="card" onSubmit={save} noValidate>
      <h2 className="card__title">{template.id ? `Edit ${template.name}` : `New ${KINDS[template.kind].toLowerCase()} template`}</h2>
      <Field id="name" label="Name" value={form.name} error={error?.fields?.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
      {COLOURS.map(([k, label]) => (
        <Field key={k} id={`colour-${k}`} label={label} type="color" className="colour-input" value={form.colours[k]} error={error?.fields?.[`colours.${k}`]} onChange={(e) => setIn('colours', k, e.target.value)} />
      ))}
      {WORDS[template.kind].map(([k, label]) => (
        <Field key={k} id={`word-${k}`} label={label} value={form.words[k]} error={error?.fields?.[`words.${k}`]} onChange={(e) => setIn('words', k, e.target.value)} />
      ))}
      <ErrorBox title={error?.message} />
      {template.published && <p className="warn-text small">This template is published. Your changes are live as soon as you save.</p>}
      <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={preview}>Download a preview</button>
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>Save template</button>
      <button type="button" className="btn btn--secondary btn--block" onClick={onCancel}>Cancel</button>
    </form>
  );
}

export default function PdfTemplatesPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(URL_BASE));
  const [editing, setEditing] = useState(null);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function toggle(t) {
    try {
      setData(await api(`${URL_BASE}/${t.id}/${t.published ? 'unpublish' : 'publish'}`, { method: 'POST' }));
      toast(t.published ? 'Taken back' : 'Published');
    } catch (err) {
      toast(err.message);
    }
  }
  // A new template starts as a copy, so there is always something to change
  const copy = (t) => setEditing({ ...t, id: null, name: `${t.name} copy`.slice(0, 60), published: false });

  return (
    <div className="screen narrow">
      <h1>Brochure templates</h1>
      <p className="muted">Every business can choose from the published templates.</p>
      {editing
        ? <TemplateForm template={editing} onCancel={() => setEditing(null)} onDone={(next) => { setData(next); setEditing(null); toast('Saved'); }} />
        : data.items.map((t) => (
          <section key={t.id} className="card">
            <div className="screen__head screen__head--split">
              <h2 className="card__title">{KINDS[t.kind]}: {t.name}</h2>
              <span className={`status-chip status-chip--${t.published ? 'active' : 'archived'}`}>{t.published ? 'Published' : 'Draft'}</span>
            </div>
            <p className="colour-row" aria-hidden="true">{COLOURS.map(([k]) => <span key={k} style={{ background: t.colours[k] }} />)}</p>
            <p className="template-actions">
              <button type="button" className="link-button" aria-label={`Edit ${KINDS[t.kind]} ${t.name}`} onClick={() => setEditing(t)}>Edit</button>
              <button type="button" className="link-button" aria-label={`Copy ${KINDS[t.kind]} ${t.name}`} onClick={() => copy(t)}>Make a copy</button>
              <button type="button" className="link-button" aria-label={`${t.published ? 'Take back' : 'Publish'} ${KINDS[t.kind]} ${t.name}`} onClick={() => toggle(t)}>{t.published ? 'Take back' : 'Publish'}</button>
            </p>
          </section>
        ))}
    </div>
  );
}
