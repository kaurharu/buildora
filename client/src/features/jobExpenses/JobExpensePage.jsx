// One expense of a subcontractor (H8) with its receipts, as both businesses see it
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { money } from '../materials/money.js';
import PaymentActions from '../payments/PaymentActions.jsx';
import PaymentNote from '../payments/PaymentNote.jsx';
import PaymentStory from '../payments/PaymentStory.jsx';
import { stateOf } from '../payments/labels.js';
import { formatDay } from '../projects/labels.js';

export default function JobExpensePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/job-expenses/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const e = data.expense;
  const [chip, label] = stateOf(e);
  const isDraft = e.status === 'draft';
  const jobPath = e.mine ? `/jobs-for-others/${e.jobId}` : `/work-packages/${e.jobId}`;

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  const post = (path, done) => run(async () => { setData(await api(`${url}/${path}`, { method: 'POST' })); toast(done); });
  const remove = () => run(async () => {
    await api(url, { method: 'DELETE' });
    toast('Expense deleted');
    navigate(jobPath, { replace: true });
  });

  return (
    <div className="screen narrow">
      <Link to={jobPath} className="back-link">‹ {e.trade}, {e.projectName}</Link>
      <div className="screen__head"><h1>{money(e.amount)}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <ErrorBox title={message} />
      {isDraft && <div className="info-box">Only your office can see this. {e.mainName} gets it when you send it.</div>}
      {e.status === 'ready' && <div className="info-box">This goes on your next progress claim for this job.</div>}
      {e.status === 'included' && <div className="info-box"><p>This is paid with <Link to={`/progress-claims/${e.claimId}`}>claim {e.claimNumber}</Link>, so nobody has to pay it separately.</p></div>}
      <PaymentNote item={e} />
      <section className="card">
        <h2 className="card__title">{e.description}</h2>
        <dl className="details">
          {!e.mine && <><dt>From</dt><dd>{e.subName}</dd></>}
          <dt>Job</dt><dd>{e.trade}, {e.projectName}</dd>
          <dt>Bought</dt><dd>{formatDay(e.spentOn)}</dd>
          {e.submittedOn && <><dt>Sent</dt><dd>{formatDay(e.submittedOn)}</dd></>}
        </dl>
        <dl className="details order-sums">
          <dt>Excl. GST</dt><dd>{money((Number(e.amount) - Number(e.gstAmount)).toFixed(2))}</dd>
          <dt>GST</dt><dd>{money(e.gstAmount)}</dd>
          <dt>Total paid</dt><dd>{money(e.amount)}</dd>
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">Receipts</h2>
        <ReceiptGrid receipts={e.receipts} url={url} canChange={e.mine && isDraft} busy={busy} run={run} onChange={setData} />
      </section>
      {!e.mine && e.payWith === 'separate' && <PaymentActions item={{ ...e, total: e.amount }} url={url} onChange={setData} reader={e.subName} />}
      {e.paymentDetails && <section className="card"><h2 className="card__title">Where to send the money</h2><p className="variation-text">{e.paymentDetails}</p></section>}
      <PaymentStory events={e.events} />
      {e.mine && isDraft && !deleting && (
        <>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => post('send', e.payWith === 'claim' ? 'Saved for your next claim' : 'Expense sent')}>
            {e.payWith === 'claim' ? 'Put it on my next claim' : `Send to ${e.mainName}`}
          </button>
          <Link className="btn btn--secondary btn--block" to={`/job-expenses/${id}/edit`}>Change details</Link>
          <button type="button" className="btn btn--danger btn--block" onClick={() => setDeleting(true)}>Delete expense</button>
        </>
      )}
      {deleting && (
        <div className="card confirm">
          <p>Delete this expense and its receipts? This cannot be undone.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setDeleting(false)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
          </div>
        </div>
      )}
      {e.mine && ['ready', 'submitted', 'rejected'].includes(e.status) && (
        <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => post('take-back', 'You can change it now')}>{e.status === 'rejected' ? 'Change it and send again' : 'Take back to change it'}</button>
      )}
    </div>
  );
}
