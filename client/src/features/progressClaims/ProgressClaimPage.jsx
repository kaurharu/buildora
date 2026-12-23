// One progress claim, as the subcontractor and the main contractor see it (H4)
import { Fragment, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import PaymentActions from '../payments/PaymentActions.jsx';
import PaymentNote from '../payments/PaymentNote.jsx';
import PaymentStory from '../payments/PaymentStory.jsx';
import { stateOf } from '../payments/labels.js';
import { formatDay } from '../projects/labels.js';
import ClaimSums from './ClaimSums.jsx';
import { claimName } from './claimText.js';

const abnText = (abn) => abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4');

export default function ProgressClaimPage() {
  const { id } = useParams();
  const url = `/api/v1/progress-claims/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const c = data.claim;
  const [chip, label] = stateOf(c);

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setAsking(false);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to={c.mine ? `/jobs-for-others/${c.jobId}` : `/work-packages/${c.jobId}`} className="back-link">‹ {c.trade}, {c.projectName}</Link>
      <div className="screen__head"><h1>Claim {c.number}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <ErrorBox title={message} />
      {c.status === 'withdrawn' && <div className="info-box">Withdrawn on {formatDay(c.withdrawnOn)}. Nothing has to be paid.</div>}
      {c.openDefects > 0 && c.status === 'submitted' && <div className="info-box"><p>{c.openDefects === 1 ? '1 defect' : `${c.openDefects} defects`} of this job {c.openDefects === 1 ? 'is' : 'are'} not closed yet. <Link to={`/work-packages/${c.jobId}`}>Open the job</Link></p></div>}
      <PaymentNote item={c} />
      <section className="card">
        <h2 className="card__title">{c.title}</h2>
        <dl className="details">
          <dt>From</dt><dd>{c.sellerName}</dd>
          <dt>ABN</dt><dd>{abnText(c.sellerAbn)}</dd>
          <dt>Bill to</dt><dd>{c.buyerName}</dd>
          <dt>For</dt><dd>{c.trade}, {c.projectName}: {claimName(c)}</dd>
          <dt>Sent</dt><dd>{formatDay(c.submittedOn)}</dd>
          <dt>Pay by</dt><dd>{formatDay(c.dueOn)}</dd>
        </dl>
        <ClaimSums claim={c} />
        {c.expenseLines?.length > 0 && !['rejected', 'withdrawn'].includes(c.status) && (
          <p className="small">Receipts: {c.expenseLines.map((e, n) => <Fragment key={e.id}>{n > 0 && ', '}<Link to={`/job-expenses/${e.id}`}>{e.description}</Link></Fragment>)}</p>
        )}
      </section>
      {!c.mine && <PaymentActions item={c} url={url} onChange={setData} reader={c.sellerName} />}
      <section className="card">
        <h2 className="card__title">How to pay</h2>
        <p className="variation-text">{c.paymentDetails}{`\nReference: ${c.number} ${c.projectName}`}</p>
        {c.note && <><h2 className="card__title">Note</h2><p className="variation-text">{c.note}</p></>}
      </section>
      <PaymentStory events={c.events} />
      <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => run(() => downloadFile(`${url}/pdf`, `${c.sellerName}-${c.number}.pdf`))}>Download PDF</button>
      {c.mine && c.status === 'submitted' && !asking && <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Withdraw this claim</button>}
      {asking && (
        <div className="card confirm">
          <p>Withdraw {c.number}? {c.buyerName} will not pay it. You can claim the same work again.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => run(async () => setData(await api(`${url}/withdraw`, { method: 'POST' })))}>Yes, withdraw</button>
          </div>
        </div>
      )}
    </div>
  );
}
