// One invoice (K1). The business edits and issues it; once issued, both sides see the same document.
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import ShareMessage from '../../components/ShareMessage.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import InvoiceActions from './InvoiceActions.jsx';
import { invoiceState } from './invoiceText.js';

const abnText = (abn) => abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4');

export default function InvoicePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const isClient = user.role === 'client';
  const { data, error, setData } = useLoad(() => api(`/api/v1/invoices/${id}`), [id]);
  const [asking, setAsking] = useState(null); // 'issue' or 'delete'
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><Link to="/invoices" className="back-link">‹ Invoices</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const i = data.invoice;
  const [chip, label] = invoiceState(i, isClient);
  const isDraft = i.status === 'draft';
  const toPay = isDraft || i.status === 'issued';

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setAsking(null);
      setBusy(false);
    }
  }
  const issue = () => run(async () => setData(await api(`/api/v1/invoices/${id}/issue`, { method: 'POST' })));
  const download = () => run(() => downloadFile(`/api/v1/invoices/${id}/pdf`, `${i.number || 'Draft-invoice'}.pdf`));
  const remove = () => run(async () => {
    await api(`/api/v1/invoices/${id}`, { method: 'DELETE' });
    toast('Draft deleted');
    navigate('/invoices', { replace: true });
  });

  return (
    <div className="screen narrow">
      <Link to="/invoices" className="back-link">‹ Invoices</Link>
      <div className="screen__head">
        <h1>{i.number || 'Draft invoice'}</h1>
        <span className={`status-chip status-chip--${chip}`}>{label}</span>
      </div>
      <ErrorBox title={message} />
      {i.status === 'cancelled' && (
        <div className="info-box">
          <div><strong>Cancelled on {formatDay(i.cancelledOn)}. Nothing has to be paid.</strong><br />Reason: {i.cancelReason}</div>
        </div>
      )}
      <section className="card">
        <h2 className="card__title">{i.title}</h2>
        <dl className="details">
          <dt>From</dt><dd>{i.seller.name}</dd>
          <dt>ABN</dt><dd>{i.seller.abn ? abnText(i.seller.abn) : 'Missing. Add it in My profile, Business.'}</dd>
          <dt>Bill to</dt><dd>{i.buyerName}</dd>
          <dt>Work at</dt><dd>{[i.jobName, i.jobAddress].filter(Boolean).join(', ')}</dd>
          {i.issuedOn && <><dt>Issued</dt><dd>{formatDay(i.issuedOn)}</dd></>}
          <dt>Pay by</dt><dd>{formatDay(i.dueOn)}</dd>
          {i.paidOn && <><dt>Paid</dt><dd>{formatDay(i.paidOn)}</dd></>}
        </dl>
        <ul className="sample-list">
          {i.lines.map((l, n) => <li key={n} className="sample-list__row"><span>{l.description}</span><span>{money(l.amount)}</span></li>)}
        </ul>
        <dl className="details order-sums">
          {i.gstRate > 0 && <><dt>Subtotal excl. GST</dt><dd>{money(i.subtotal)}</dd><dt>GST {i.gstRate}%</dt><dd>{money(i.gst)}</dd></>}
          <dt>Total</dt><dd>{money(i.total)}</dd>
        </dl>
      </section>
      {((toPay && i.paymentDetails) || i.notes) && (
        <section className="card">
          {toPay && i.paymentDetails && <><h2 className="card__title">How to pay</h2><p className="variation-text">{i.paymentDetails}{i.number && `\nReference: ${i.number}`}</p></>}
          {i.notes && <><h2 className="card__title">Notes</h2><p className="variation-text">{i.notes}</p></>}
        </section>
      )}
      <p><button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={download}>Download PDF</button></p>

      {!isClient && i.status === 'issued' && (
        <div className="card">
          <strong>{i.buyerName} can see this invoice</strong>
          <p className="muted">They have a notification in Buildora. You can also send them a message with the link.</p>
          <ShareMessage email={i.clientEmail} phone={i.clientPhone} subject={`Invoice ${i.number}: ${i.jobName}`}
            message={`Hi ${i.buyerName.split(' ')[0]},\n\nInvoice ${i.number} for ${i.jobName} is ready in Buildora: ${money(i.total)}, please pay by ${formatDay(i.dueOn)}.\n${window.location.origin}/invoices/${i.id}\n\nRegards,\n${user.fullName}\n${i.seller.name}`} />
        </div>
      )}
      {!isClient && ['issued', 'paid'].includes(i.status) && <InvoiceActions invoice={i} onChange={setData} />}
      {!isClient && isDraft && !asking && (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('issue')}>Issue to client</button>
          <Link className="btn btn--secondary btn--block" to={`/invoices/${id}/edit`}>Edit invoice</Link>
          <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking('delete')}>Delete draft</button>
        </>
      )}
      {asking && (
        <div className="card">
          <p>{asking === 'issue' ? `Issue this invoice to ${i.buyerName} for ${money(i.total)}? It gets a number and can no longer be changed.` : 'Delete this draft? This cannot be undone.'}</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(null)}>Go back</button>
            <button type="button" className={`btn btn--${asking === 'issue' ? 'primary' : 'danger'}`} disabled={busy} onClick={asking === 'issue' ? issue : remove}>{asking === 'issue' ? 'Yes, issue' : 'Yes, delete'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
