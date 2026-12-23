// The owner downloads everything the business has in Buildora (K7): the lists, and the files of each project
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';

const size = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0)} MB`);

export default function ExportPage() {
  const toast = useToast();
  const { data, error } = useLoad(() => api('/api/v1/export'));
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(null);

  async function download(key, path, fileName, body = {}) {
    setProblem(null);
    if (!password) return setProblem('Enter your password first');
    setBusy(key);
    try {
      await downloadFile(`/api/v1/export/${path}`, fileName, { method: 'POST', body: { password, ...body } });
      toast('Download finished');
    } catch (err) {
      if (err.fields?.password) setProblem(err.fields.password);
      else toast(err.message || 'The download stopped. Please try again.');
    } finally {
      setBusy(null);
    }
    return undefined;
  }

  return (
    <div className="screen narrow">
      <Link className="back-link" to="/settings">‹ Settings</Link>
      <h1>Download your data</h1>
      <p className="muted">The downloads contain names, pay and bank details. Keep them in a safe place.</p>
      <form className="card" onSubmit={(e) => e.preventDefault()}>
        <Field id="password" label="Your password" type="password" autoComplete="current-password" value={password} error={problem} hint="We ask again, so nobody else can do this on your computer." onChange={(e) => setPassword(e.target.value)} />
      </form>
      <section className="card">
        <h2 className="card__title">All lists</h2>
        <p>Projects, people, orders, invoices, hours, pay, safety and everything else, as files for a spreadsheet.</p>
        <button type="button" className="btn btn--primary" disabled={!!busy} onClick={() => download('lists', 'lists', 'buildora-lists.zip')}>{busy === 'lists' ? 'Preparing…' : 'Download all lists'}</button>
      </section>
      <section className="card">
        <h2 className="card__title">Photos and documents</h2>
        {error && <p className="field__error">{error.message}</p>}
        {data?.groups.length === 0 && <p className="muted">No files yet</p>}
        <ul className="plain-list">
          {data?.groups.map((g) => {
            const name = g.name || 'Other files';
            const key = g.projectId || 'other';
            return (
              <li key={key} className="doc-row">
                <div className="list-card__main"><strong>{name}</strong><span className="muted small">{g.files} {g.files === 1 ? 'file' : 'files'}, {size(g.bytes)}</span></div>
                <button type="button" className="btn btn--secondary" disabled={!!busy} aria-label={`Download the files of ${name}`}
                  onClick={() => download(key, 'files', `buildora-files-${name}.zip`, { projectId: g.projectId })}>{busy === key ? 'Preparing…' : 'Download'}</button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
