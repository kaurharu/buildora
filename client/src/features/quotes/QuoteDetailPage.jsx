// One quote as the business sees it: the client's prices, and the costs and markup behind them
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import { address, formatDay } from '../projects/labels.js';
import SendQuote from './SendQuote.jsx';
import { STATUS_CHIPS, STATUS_LABELS } from './quoteText.js';

export default function QuoteDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/quotes/${id}`), [id]);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const q = data.quote;

  async function remove() {
    setBusy(true);
    try {
      await api(`/api/v1/quotes/${id}`, { method: 'DELETE' });
      toast(`${q.number} deleted`);
      navigate('/quotes', { replace: true });
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/quotes" className="back-link">‹ Quotes</Link>
      <div className="screen__head">
        <h1>{q.number}</h1>
        <span className={`status-chip status-chip--${STATUS_CHIPS[q.status]}`}>{STATUS_LABELS[q.status]}</span>
      </div>
      <SendQuote quote={q} onChange={(quote) => setData({ quote })} />
      <section className="card">
        <dl className="details">
          <dt>Job</dt><dd>{q.title}</dd>
          <dt>Client</dt><dd><Link to={`/clients/${q.clientId}`}>{q.clientName}</Link></dd>
          <dt>For</dt><dd>{q.forProjectId ? <Link to={`/projects/${q.forProjectId}`}>{q.forProjectName}</Link> : 'New work'}</dd>
          {q.forProjectId && <><dt>Budget</dt><dd>{q.replacesBudget ? 'Replaces the project budget' : 'Extra work, added to the budget'}</dd></>}
          {address(q) && <><dt>Site</dt><dd>{address(q)}</dd></>}
          <dt>Dates</dt><dd>{formatDay(q.startDate)} to {formatDay(q.targetEndDate)}</dd>
          <dt>Valid until</dt><dd>{formatDay(q.validUntil)}</dd>
          {q.stageTemplateName && <><dt>Stages</dt><dd>{q.stageTemplateName}</dd></>}
          {q.specTemplateName && <><dt>Specification</dt><dd>{q.specTemplateName}</dd></>}
          {q.notes && <><dt>Notes</dt><dd>{q.notes}</dd></>}
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">What the client pays</h2>
        <ul className="sample-list">
          {q.lines.map((l, i) => (
            <li key={i} className="sample-list__row">
              <div>
                <strong>{l.description}</strong>
                <span className="muted small">{[l.costCode, `costs you ${money(l.costAmount)}`].filter(Boolean).join(' · ')}</span>
              </div>
              <span>{money(l.price)}</span>
            </li>
          ))}
        </ul>
        <dl className="details order-sums">
          <dt>Subtotal excl. GST</dt><dd>{money(q.subtotal)}</dd>
          <dt>GST</dt><dd>{money(q.gst)}</dd>
          <dt>Total</dt><dd>{money(q.total)}</dd>
        </dl>
      </section>
      <section className="card">
        <h2 className="card__title">Only you see this</h2>
        <dl className="details">
          <dt>Your cost</dt><dd>{money(q.costTotal)}</dd>
          <dt>Markup</dt><dd>{q.markupPct}%</dd>
          <dt>Expected profit</dt><dd>{money(q.profit)}</dd>
        </dl>
      </section>
      {q.status === 'draft' && (
        <>
          <Link className="btn btn--secondary btn--block" to={`/quotes/${id}/edit`}>Edit quote</Link>
          {asking ? (
            <div className="card">
              <p>Delete {q.number}? This cannot be undone.</p>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Keep it</button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn btn--danger btn--block" onClick={() => setAsking(true)}>Delete draft</button>
          )}
        </>
      )}
    </div>
  );
}
