// One quote as the client sees it (B2, B3): the price, then Accept or Decline
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { address, formatDay } from '../projects/labels.js';
import { clientStatus, localDay } from './quoteText.js';

export default function ClientQuotePage() {
  const { id } = useParams();
  const { data, error, reload, setData } = useLoad(() => api(`/api/v1/client-quotes/${id}`), [id]);
  const [asking, setAsking] = useState(null); // 'accept' or 'decline'
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><Link to="/quotes" className="back-link">‹ Quotes</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const q = data.quote;
  const [chip, label] = clientStatus(q);
  const total = `${money(q.total)}${q.gstRate > 0 ? ' incl. GST' : ''}`;

  async function answer() {
    setBusy(true);
    setMessage(null);
    try {
      // sentAt tells the API which version is on this screen
      const body = asking === 'accept' ? { sentAt: q.sentAt } : { sentAt: q.sentAt, reason };
      setData(await api(`/api/v1/client-quotes/${id}/${asking}`, { method: 'POST', body }));
    } catch (err) {
      setMessage(err.message);
      if (err.code === 'QUOTE_CHANGED') await reload();
    } finally {
      setAsking(null);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/quotes" className="back-link">‹ Quotes</Link>
      <div className="screen__head">
        <h1>{q.title}</h1>
        <span className={`status-chip status-chip--${chip}`}>{label}</span>
      </div>
      <ErrorBox title={message} />
      {q.status === 'accepted' && <div className="info-box">You accepted this quote{q.decidedAt && ` on ${localDay(q.decidedAt)}`}. Your builder will be in touch about the next steps.</div>}
      {q.projectId && <p><Link className="btn btn--primary btn--block" to={`/projects/${q.projectId}`}>Open your project</Link></p>}
      {q.status === 'declined' && <div className="info-box">You declined this quote{q.decidedAt && ` on ${localDay(q.decidedAt)}`}.</div>}
      {q.expired && <div className="info-box">This quote expired on {formatDay(q.validUntil)}. Ask your builder to send it again.</div>}

      <section className="card">
        <dl className="details">
          <dt>From</dt><dd>{q.from.businessName}</dd>
          {q.from.abn && <><dt>ABN</dt><dd>{q.from.abn.replace(/(\d{2})(\d{3})(\d{3})(\d{3})/, '$1 $2 $3 $4')}</dd></>}
          <dt>Quote</dt><dd>{q.number}, sent {localDay(q.sentAt)}</dd>
          {q.forProjectName && <><dt>Project</dt><dd>{q.forProjectName}</dd></>}
          {address(q) && <><dt>Site</dt><dd>{address(q)}</dd></>}
          <dt>Work dates</dt><dd>{formatDay(q.startDate)} to {formatDay(q.targetEndDate)}</dd>
          <dt>Valid until</dt><dd>{formatDay(q.validUntil)}</dd>
          {q.notes && <><dt>Notes</dt><dd>{q.notes}</dd></>}
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">The work</h2>
        <ul className="sample-list">
          {q.lines.map((l, i) => <li key={i} className="sample-list__row"><span>{l.description}</span><span>{money(l.price)}</span></li>)}
        </ul>
        <dl className="details order-sums">
          <dt>Subtotal</dt><dd>{money(q.subtotal)}</dd>
          <dt>GST</dt><dd>{money(q.gst)}</dd>
          <dt>Total</dt><dd>{money(q.total)}</dd>
        </dl>
      </section>

      {q.status === 'sent' && !q.expired && (asking ? (
        <div className="card">
          {asking === 'accept'
            ? <p>Accept this quote? You agree to {total} for the work listed above.</p>
            : <Field id="reason" label="Reason" optional as="textarea" rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} hint="Your builder sees this and can send you a new price." />}
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(null)}>Go back</button>
            <button type="button" className={`btn ${asking === 'accept' ? 'btn--primary' : 'btn--danger'}`} disabled={busy} onClick={answer}>{asking === 'accept' ? 'Yes, accept' : 'Yes, decline'}</button>
          </div>
        </div>
      ) : (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('accept')}>Accept quote</button>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => setAsking('decline')}>Decline</button>
        </>
      ))}
    </div>
  );
}
