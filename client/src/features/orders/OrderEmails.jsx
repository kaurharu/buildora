// The conversation about an order, oldest first, with replies from the supplier (UI Design 7.17)
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { money } from '../materials/money.js';
import { dayText, newPrices } from './orderText.js';

const when = (iso) => new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const isAnswer = (e) => e.direction === 'in' && !e.automatic;

// onReplied: called when the first answer arrives, so the order can show its new status
export default function OrderEmails({ order, onReplied, onChange }) {
  const toast = useToast();
  const url = `/api/v1/orders/${order.id}`;
  const [thread, setThread] = useState(null);
  const [checking, setChecking] = useState(true);
  const [sending, setSending] = useState(false);
  const [body, setBody] = useState('');
  const [message, setMessage] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const replied = useRef(onReplied);
  replied.current = onReplied;

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const latest = await api(`${url}/emails/sync`, { method: 'POST' });
      setThread(latest);
      if (latest.items.some(isAnswer)) replied.current?.();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setChecking(false);
    }
  }, [url]);

  // Show what we have at once, then look in the mailbox
  useEffect(() => {
    api(`${url}/emails`).then((saved) => setThread((t) => t || saved)).catch((err) => setMessage(err.message));
    check();
  }, [url, check]);

  async function send(e) {
    e.preventDefault();
    setSending(true);
    setMessage(null);
    setFieldError(null);
    try {
      setThread(await api(`${url}/reply`, { method: 'POST', body: { body } }));
      setBody('');
      toast('Reply sent');
    } catch (err) {
      setFieldError(err.fields?.body);
      setMessage(err.message);
    } finally {
      setSending(false);
    }
  }

  async function cancelReminder() {
    try {
      onChange((await api(`${url}/reminder`, { method: 'DELETE' })).order);
      toast('Reminder cancelled');
    } catch (err) {
      setMessage(err.message);
    }
  }

  const prices = thread && ['sent', 'replied'].includes(order.status) ? newPrices(thread.items, order) : [];

  return (
    <section className="card">
      <div className="screen__head screen__head--split">
        <h2 className="card__title">Emails</h2>
        <button type="button" className="filter" disabled={checking} onClick={check}>{checking ? 'Checking…' : 'Check for replies'}</button>
      </div>
      <ErrorBox title={message} />
      {thread?.problem && <p className="warn-text small">{thread.problem}</p>}
      {order.reminderOn && (
        <p className="muted small">
          No reply yet. Buildora sends one reminder on {dayText(order.reminderOn)}.{' '}
          <button type="button" className="link-button" onClick={cancelReminder}>Cancel reminder</button>
        </p>
      )}
      {prices.length > 0 && (
        <div className="price-alert" role="status">
          <p>The supplier mentions <strong>{prices.map((p) => money(p)).join(', ')}</strong>, which is not on this order.</p>
          <Link className="btn btn--secondary" to={`/orders/${order.id}/prices`}>Update prices</Link>
        </div>
      )}
      {thread?.items.map((e) => (
        <article key={e.id} className={`order-email order-email--${e.direction}`}>
          <p className="muted small">{e.direction === 'out' ? `Sent to ${e.to}` : `From ${e.from}`} · {when(e.sentAt)}{e.automatic && ' · automatic message'}</p>
          <strong>{e.subject}</strong>
          <p className="order-email__body">{e.body}</p>
          {e.attachments?.length > 0 && <p className="muted small">Attached: {e.attachments.join(', ')} (open it in your mailbox)</p>}
        </article>
      ))}
      {thread?.canReply && (
        <form onSubmit={send} noValidate>
          <Field id="reply" label="Reply" as="textarea" rows={4} value={body} error={fieldError} onChange={(e) => setBody(e.target.value)} />
          <button className="btn btn--primary btn--block" type="submit" disabled={sending || !body.trim()}>{sending ? 'Sending…' : 'Send reply'}</button>
        </form>
      )}
      {thread && !thread.canReply && thread.mailboxName && <p className="muted small">Sent by {thread.mailboxName}, who can reply from their mailbox.</p>}
    </section>
  );
}
