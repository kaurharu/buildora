// A published revision as a record: the exact text and who signed it, also after a newer one came out (I1)
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import RevisionText from './RevisionText.jsx';
import { momentText } from './swmsText.js';

export default function SwmsRevisionPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/swms/revisions/${id}`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const r = data.revision;
  return (
    <div className="screen narrow">
      <Link to={`/swms/${r.swmsId}`} className="back-link">‹ SWMS</Link>
      <h1>{r.title}</h1>
      <p className="muted">Revision {r.number}, published {momentText(r.publishedAt)} by {r.publishedBy}</p>
      {r.status === 'old' && <div className="info-box">There is a newer revision. This one is kept as a record.</div>}
      {r.changeNote && <p>What changed: {r.changeNote}</p>}
      <RevisionText revision={r} />
      <section className="card">
        <h2 className="card__title">Signed by</h2>
        {r.signatures.length === 0 && <p className="muted">Nobody signed this revision.</p>}
        <ul className="sample-list">{r.signatures.map((s) => <li key={s.id} className="sample-list__row"><span>{s.name}</span><span className="muted small">{momentText(s.signedAt)}</span></li>)}</ul>
      </section>
    </div>
  );
}
