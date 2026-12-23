// Contracts, letters and certificates of one worker (3.21). userId: whose, when the office looks; else my own.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { uploadPersonDocument } from '../../api/upload.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';

const CATEGORIES = { contract: 'Contract', letter: 'Letter', certificate: 'Certificate', other: 'Other' };
const EMPTY = { title: '', category: 'contract', file: null };

export default function PersonDocuments({ userId }) {
  const toast = useToast();
  const list = useLoad(() => api(`/api/v1/person-documents${userId ? `?userId=${userId}` : ''}`), [userId]);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null);

  async function run(action) {
    setBusy(true);
    setErrors({});
    try {
      list.setData(await action());
      setForm(null);
      setAsking(null);
    } catch (err) {
      setErrors(err.fields || {});
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  const add = (e) => {
    e.preventDefault();
    if (!form.file) return setErrors({ file: 'Choose a file' });
    return run(async () => {
      const next = await uploadPersonDocument(form.file, { userId, title: form.title, category: form.category });
      toast('Document added');
      return next;
    });
  };

  return (
    <section className="card">
      <h2 className="card__title">Documents</h2>
      <p className="muted small">{userId ? 'Only this person and your office see these.' : 'Only you and the office see these.'}</p>
      {list.loading && !list.data && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.data?.items.length === 0 && <p>No documents yet</p>}
      <ul className="plain-list">
        {list.data?.items.map((d) => (
          <li key={d.id} className="doc-row">
            <div className="list-card__main">
              <a href={d.url} target="_blank" rel="noreferrer">{d.title}</a>
              <span className="muted small">{CATEGORIES[d.category]} · {new Date(d.createdAt).toLocaleDateString('en-AU')} · {d.uploadedByName}</span>
            </div>
            {d.canDelete && (
              <button type="button" className="btn btn--link danger-link" disabled={busy} aria-label={asking === d.id ? `Yes, delete ${d.title}` : `Delete ${d.title}`} onBlur={() => setAsking(null)}
                onClick={() => (asking === d.id ? run(() => api(`/api/v1/person-documents/${d.id}`, { method: 'DELETE' })) : setAsking(d.id))}>{asking === d.id ? 'Yes, delete' : 'Delete'}</button>
            )}
          </li>
        ))}
      </ul>
      {!form && <button type="button" className="btn btn--secondary" onClick={() => setForm(EMPTY)}>+ Add a document</button>}
      {form && (
        <form onSubmit={add} noValidate>
          <Field id="doc-title" label="Name" maxLength={120} value={form.title} error={errors.title} placeholder="Employment contract 2027" onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <div className="field">
            <label htmlFor="doc-category">What is it?</label>
            <select id="doc-category" className="select select--block" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="doc-file">File</label>
            <input id="doc-file" type="file" accept="application/pdf,image/*" onChange={(e) => setForm({ ...form, file: e.target.files[0] ?? null })} />
            {errors.file || errors.mimeType ? <p className="field__error">{errors.file || errors.mimeType}</p> : <p className="field__hint">PDF or photo, up to 10 MB. Never add papers that show a Tax File Number.</p>}
          </div>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setForm(null)}>Cancel</button>
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Adding…' : 'Add document'}</button>
          </div>
        </form>
      )}
    </section>
  );
}
