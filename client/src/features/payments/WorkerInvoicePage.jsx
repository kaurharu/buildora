// One invoice from an ABN worker (F3, F4), as the worker and the office see it
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { formatDay } from '../projects/labels.js';
import BilledHours from './BilledHours.jsx';
import PaymentActions from './PaymentActions.jsx';
import PaymentNote from './PaymentNote.jsx';
import PaymentStory from './PaymentStory.jsx';
import { stateOf } from './labels.js';

const abnText = (abn) => abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4');

export default function WorkerInvoicePage() {
  const { id } = useParams();
  const isWorker = useAuth().user.role === 'employee';
  const url = `/api/v1/worker-invoices/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [asking, setAsking] = useState(false);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = isWorker ? <Link to="/my-invoices" className="back-link">‹ My Invoices</Link> : <Link to="/payments" className="back-link">‹ Expenses and payments</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const i = data.invoice;
  const [chip, label] = stateOf(i);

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
      {back}
      <div className="screen__head"><h1>{i.number}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <ErrorBox title={message} />
      {i.status === 'withdrawn' && <div className="info-box">Withdrawn on {formatDay(i.withdrawnOn)}. Nothing has to be paid.</div>}
      <PaymentNote item={i} />
      <section className="card">
        <h2 className="card__title">{i.title}</h2>
        <dl className="details">
          <dt>From</dt><dd>{i.sellerName}</dd>
          <dt>ABN</dt><dd>{abnText(i.sellerAbn)}</dd>
          <dt>Bill to</dt><dd>{i.buyerName}</dd>
          <dt>Sent</dt><dd>{formatDay(i.submittedOn)}</dd>
          <dt>Pay by</dt><dd>{formatDay(i.dueOn)}</dd>
        </dl>
        <BilledHours lines={i.lines} bill={i} />
      </section>
      {!isWorker && <PaymentActions item={i} url={url} onChange={setData} />}
      <section className="card">
        <h2 className="card__title">How to pay</h2>
        <p className="variation-text">{i.paymentDetails}{`\nReference: ${i.number}`}</p>
        {i.note && <><h2 className="card__title">Note</h2><p className="variation-text">{i.note}</p></>}
      </section>
      <PaymentStory events={i.events} />
      <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => run(() => downloadFile(`${url}/pdf`, `${i.workerName}-${i.number}.pdf`))}>Download PDF</button>
      {isWorker && i.status === 'submitted' && !asking && <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Withdraw this invoice</button>}
      {asking && (
        <div className="card">
          <p>Withdraw {i.number}? The office will not pay it. You can put the same hours on a new invoice.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => run(async () => setData(await api(`${url}/withdraw`, { method: 'POST' })))}>Yes, withdraw</button>
          </div>
        </div>
      )}
    </div>
  );
}
