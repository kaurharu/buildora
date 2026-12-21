// Project document vault (1.14): plans, contracts, permits and certificates in folders.
// The owner and Office Admin add documents and choose which ones the client can see.
import { useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { uploadProjectFile } from '../../api/upload.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';

export const DOC_CATEGORIES = ['Plans and drawings', 'Contract', 'Permits and approvals', 'Engineering', 'Certificates', 'Quotes and invoices', 'Other'];
const ADMINS = ['owner', 'office_admin'];

function sizeText(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function DocumentsTab({ data }) {
  const { user } = useAuth();
  const toast = useToast();
  const p = data.project;
  const isAdmin = ADMINS.includes(user.role);
  const canAdd = isAdmin && p.status !== 'closed';
  const inputRef = useRef(null);
  const [category, setCategory] = useState(DOC_CATEGORIES[0]);
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const docs = useLoad(() => api(`/api/v1/projects/${p.id}/files?kind=document`), [p.id]);
  const items = docs.data?.items || [];

  async function onFiles(e) {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    setBusy(true);
    const added = [];
    for (const file of files) {
      try {
        added.push(await uploadProjectFile(p.id, file, { kind: 'document', category, shareWithClient: share }));
      } catch (err) {
        toast(err.message);
      }
    }
    setBusy(false);
    if (added.length) {
      docs.setData({ items: [...added, ...items] });
      toast(added.length === 1 ? 'Document added' : `${added.length} documents added`);
    }
  }

  async function setShared(doc, value) {
    try {
      const { file } = await api(`/api/v1/files/${doc.id}`, { method: 'PATCH', body: { shareWithClient: value } });
      docs.setData({ items: items.map((d) => (d.id === doc.id ? file : d)) });
      toast(value ? 'Shared with the client' : 'No longer shared with the client');
    } catch (err) {
      toast(err.message);
    }
  }

  async function remove(doc) {
    try {
      await api(`/api/v1/files/${doc.id}`, { method: 'DELETE' });
      docs.setData({ items: items.filter((d) => d.id !== doc.id) });
      toast('Document deleted');
    } catch (err) {
      toast(err.message);
    }
  }

  // Folders in a fixed order, then any other category
  const folders = [...new Set([...DOC_CATEGORIES, ...items.map((d) => d.category || 'Other')])]
    .map((name) => [name, items.filter((d) => (d.category || 'Other') === name)])
    .filter(([, list]) => list.length > 0);

  return (
    <div>
      {canAdd && (
        <div className="card photo-add">
          <div className="field">
            <label htmlFor="doc-category">Folder</label>
            <select id="doc-category" className="select select--block" value={category} onChange={(e) => setCategory(e.target.value)}>
              {DOC_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <label className="check">
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} />
            <span>Share with the client</span>
          </label>
          <input ref={inputRef} type="file" accept="application/pdf,image/*" multiple hidden onChange={onFiles} data-testid="doc-input" />
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => inputRef.current.click()}>
            {busy ? 'Uploading…' : 'Add documents'}
          </button>
          <p className="muted small">PDF or photo, up to 10 MB each.</p>
        </div>
      )}

      {docs.loading && !docs.data && <p className="muted">Loading documents…</p>}
      {docs.error && <div className="card empty"><strong>{docs.error.message}</strong></div>}
      {docs.data && items.length === 0 && (
        <div className="card empty">
          <strong>No documents yet</strong>
          <p className="muted small">{user.role === 'client' ? 'Your builder will share plans and certificates here.' : 'Plans, contracts, permits and certificates for this project go here.'}</p>
        </div>
      )}

      {folders.map(([name, list]) => (
        <section key={name} className="doc-folder">
          <h2 className="card__title">{name} <span className="muted small">({list.length})</span></h2>
          <ul className="list">
            {list.map((d) => (
              <li key={d.id} className="list-card">
                <div className="list-card__main">
                  <a href={d.url} target="_blank" rel="noreferrer" className="doc-link">{d.originalName}</a>
                  <span className="muted small">
                    {[sizeText(d.sizeBytes), new Date(d.createdAt).toLocaleDateString('en-AU'), d.uploadedByName].join(' · ')}
                  </span>
                  {isAdmin && (
                    <label className="check small">
                      <input type="checkbox" checked={d.shareWithClient} disabled={p.status === 'closed'} onChange={(e) => setShared(d, e.target.checked)} aria-label={`Share ${d.originalName} with the client`} />
                      <span>Client can see</span>
                    </label>
                  )}
                </div>
                {isAdmin && p.status !== 'closed' && <DeleteButton name={d.originalName} onDelete={() => remove(d)} />}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// First press arms it, second press deletes
function DeleteButton({ name, onDelete }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" className="btn btn--link danger-link" aria-label={armed ? `Confirm delete ${name}` : `Delete ${name}`}
      onClick={() => (armed ? onDelete() : setArmed(true))} onBlur={() => setArmed(false)}>
      {armed ? 'Delete?' : 'Delete'}
    </button>
  );
}
