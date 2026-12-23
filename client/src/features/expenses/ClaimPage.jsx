// One expense claim (F11) with its receipts, as the worker and the office see it
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadReceipt } from '../../api/upload.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { money } from '../materials/money.js';
import PaymentActions from '../payments/PaymentActions.jsx';
import PaymentNote from '../payments/PaymentNote.jsx';
import PaymentStory from '../payments/PaymentStory.jsx';
import { stateOf } from '../payments/labels.js';
import CostCodeCard from './CostCodeCard.jsx';
import { formatDay } from '../projects/labels.js';

export default function ClaimPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const input = useRef(null);
  const isWorker = ['employee', 'supervisor'].includes(useAuth().user.role);
  const url = `/api/v1/expense-claims/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const back = isWorker ? <Link to="/my-expenses" className="back-link">‹ My Expenses</Link> : <Link to="/payments" className="back-link">‹ Expenses and payments</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const c = data.claim;
  const [chip, label] = stateOf(c);
  const isDraft = c.status === 'draft';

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
  const add = (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    run(async () => { for (const file of files) setData(await uploadReceipt(id, file)); });
  };
  const remove = () => run(async () => {
    await api(url, { method: 'DELETE' });
    toast('Claim deleted');
    navigate('/my-expenses', { replace: true });
  });

  return (
    <div className="screen narrow">
      {back}
      <div className="screen__head"><h1>{money(c.amount)}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <ErrorBox title={message} />
      {isDraft && <div className="info-box">Only you can see this. The office gets it when you send it.</div>}
      <PaymentNote item={c} />
      <section className="card">
        <h2 className="card__title">{c.description}</h2>
        <dl className="details">
          {!isWorker && <><dt>From</dt><dd>{c.workerName}</dd></>}
          <dt>Project</dt><dd>{c.projectName}</dd>
          <dt>Category</dt><dd>{c.category}</dd>
          <dt>Bought</dt><dd>{formatDay(c.spentOn)}</dd>
          {c.submittedOn && <><dt>Sent</dt><dd>{formatDay(c.submittedOn)}</dd></>}
        </dl>
        <dl className="details order-sums">
          <dt>Excl. GST</dt><dd>{money((Number(c.amount) - Number(c.gstAmount)).toFixed(2))}</dd>
          <dt>GST</dt><dd>{money(c.gstAmount)}</dd>
          <dt>Total paid</dt><dd>{money(c.amount)}</dd>
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">Receipts</h2>
        {c.receipts.length === 0 && <p className="muted">No receipt yet. Add one to send this claim.</p>}
        <ul className="photo-grid variation-photos">
          {c.receipts.map((r, i) => (
            <li key={r.id}>
              <a className="photo-tile receipt-tile" href={r.url} target="_blank" rel="noreferrer">{r.isPdf ? <span>PDF</span> : <img src={r.url} alt={`Receipt ${i + 1}`} loading="lazy" />}</a>
              {isWorker && isDraft && (
                <button type="button" className="link-button small" disabled={busy} aria-label={`Remove receipt ${i + 1}`} onClick={() => run(async () => setData(await api(`${url}/receipts/${r.id}`, { method: 'DELETE' })))}>Remove</button>
              )}
            </li>
          ))}
        </ul>
        {isWorker && isDraft && c.receipts.length < 5 && (
          <>
            <input ref={input} type="file" accept="image/*,application/pdf" multiple hidden onChange={add} data-testid="receipt-input" />
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => input.current.click()}>{busy ? 'One moment…' : 'Add photo or PDF'}</button>
          </>
        )}
      </section>
      {!isWorker && <CostCodeCard claim={c} url={url} onChange={setData} />}
      {!isWorker && <PaymentActions item={{ ...c, total: c.amount }} url={url} onChange={setData} />}
      <section className="card"><h2 className="card__title">Where to send the money</h2><p className="variation-text">{c.paymentDetails}</p></section>
      <PaymentStory events={c.events} />
      {isWorker && isDraft && !deleting && (
        <>
          <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => post('submit', 'Claim sent')}>Send to the office</button>
          <Link className="btn btn--secondary btn--block" to={`/expense-claims/${id}/edit`}>Change details</Link>
          <button type="button" className="btn btn--danger btn--block" onClick={() => setDeleting(true)}>Delete claim</button>
        </>
      )}
      {deleting && (
        <div className="card">
          <p>Delete this claim and its receipts? This cannot be undone.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setDeleting(false)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
          </div>
        </div>
      )}
      {isWorker && ['submitted', 'rejected'].includes(c.status) && <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => post('take-back', 'You can change it now')}>{c.status === 'rejected' ? 'Change it and send again' : 'Take back to change it'}</button>}
    </div>
  );
}
