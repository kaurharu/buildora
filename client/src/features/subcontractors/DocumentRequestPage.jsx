// Another contractor asks for our insurance and licences: see what is missing, then share or stop sharing (H1)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import DocumentList from './DocumentList.jsx';

export default function DocumentRequestPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/document-requests/${id}`), [id]);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><Link to="/jobs-for-others" className="back-link">‹ Jobs for other contractors</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const r = data.request;

  async function send(step, done) {
    setBusy(true);
    try {
      setData(await api(`/api/v1/document-requests/${id}/${step}`, { method: 'POST' }));
      toast(done);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/jobs-for-others" className="back-link">‹ Jobs for other contractors</Link>
      <h1>Documents for {r.businessName}</h1>
      <p className="muted">{r.businessName} needs these before you can work for them.</p>
      <section className="card">
        <DocumentList items={r.items} />
        {!r.good && <p className="warn-text small">Something is missing or out of date.{user.role !== 'owner' && ' The owner of your business adds these documents.'}</p>}
        {user.role === 'owner' && <Link className="btn btn--secondary btn--block" to="/profile?tab=licences">{r.good ? 'Open my licences' : 'Add it in My profile'}</Link>}
        {r.items.some((i) => i.key === 'swms') && <Link className="btn btn--secondary btn--block" to="/swms">Open my SWMS</Link>}
      </section>
      {r.shared ? (
        <>
          <p className="muted small">{r.businessName} can see these documents. When you renew one in My profile, they see the new one by itself.</p>
          <button type="button" className="btn btn--link btn--block danger-link" disabled={busy} onClick={() => send('unshare', 'No longer shared')}>Stop sharing</button>
        </>
      ) : (
        <>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => send('share', `Shared with ${r.businessName}`)}>Share with {r.businessName}</button>
          <p className="muted small">They see the type, number, expiry date and file of these documents only. You can stop sharing at any time.</p>
        </>
      )}
    </div>
  );
}
