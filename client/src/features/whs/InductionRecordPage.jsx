// One signed induction (I4), with the text exactly as it was on that day
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDay } from '../projects/labels.js';
import { InductionText } from './InductionPage.jsx';
import { Signature } from './SignaturePad.jsx';
import { momentText } from './swmsText.js';

export default function InductionRecordPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/inductions/records/${id}`), [id]);
  if (error) return <div className="screen"><Link to="/inductions" className="back-link">‹ Site inductions</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const r = data.record;
  return (
    <div className="screen narrow">
      <Link to={`/inductions/${r.projectId}`} className="back-link">‹ {r.projectName}</Link>
      <h1>{r.name}</h1>
      <section className="card">
        <dl className="details"><dt>Signed</dt><dd>{momentText(r.signedAt)}</dd><dt>Valid until</dt><dd>{formatDay(r.expiresOn)}</dd></dl>
        <Signature path={r.signature} name={r.name} />
      </section>
      <InductionText points={r.points} emergency={r.emergency} />
    </div>
  );
}
