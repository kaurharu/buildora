// Insurance and licences of one subcontractor (H1). They stay private until the subcontractor shares them.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import DocumentList from './DocumentList.jsx';

function explain({ items, shared, askedAt, ok }, name) {
  if (items.length === 0) return 'You don’t ask subcontractors for any documents.';
  if (!shared) return askedAt ? `You asked on ${new Date(askedAt).toLocaleDateString('en-AU')}. ${name} hasn’t shared them yet.` : `Ask ${name} to share these. They can’t get a job from you before that.`;
  return ok ? 'Everything is in order.' : `${name} can’t get a new job until this is fixed.`;
}

export default function SubcontractorDocuments({ sub }) {
  const toast = useToast();
  const path = `/api/v1/subcontractors/${sub.id}/documents`;
  const { data, error, setData } = useLoad(() => api(path), [path]);
  const [busy, setBusy] = useState(false);

  async function ask() {
    setBusy(true);
    try {
      setData(await api(`${path}/ask`, { method: 'POST' }));
      toast(`${sub.businessName} was asked`);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return null;
  const d = data.documents;
  return (
    <section className="card">
      <h2 className="card__title">Insurance and licences</h2>
      <DocumentList items={d.items} />
      <p className={d.ok ? 'muted small' : 'warn-text small'}>{explain(d, sub.businessName)}</p>
      {!d.ok && sub.status === 'active' && (
        <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={ask}>{d.askedAt ? 'Ask again' : 'Ask for documents'}</button>
      )}
      <Link to="/subcontractors/requirements" className="small">Choose required documents</Link>
    </section>
  );
}
