// One enquiry: the conversation of two businesses (5.16)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { formatDay } from '../projects/labels.js';
import { dayBox, timeText } from '../time/hours.js';

export default function EnquiryPage() {
  const { id } = useParams();
  const toast = useToast();
  const url = `/api/v1/enquiries/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [id]);
  const [text, setText] = useState('');
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { enquiry: e, messages } = data;

  async function run(action) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }
  const send = (event) => {
    event.preventDefault();
    return run(async () => {
      setData(await api(`${url}/messages`, { method: 'POST', body: { body: text } }));
      setText('');
    });
  };
  const close = () => run(async () => {
    setData(await api(`${url}/close`, { method: 'POST' }));
    setClosing(false);
  });
  const add = () => run(async () => {
    await api('/api/v1/subcontractors', { method: 'POST', body: { contractorId: e.otherId } });
    setData({ ...data, enquiry: { ...e, listStatus: 'active' } });
    toast(`${e.otherName} added`);
  });

  return (
    <div className="screen narrow">
      <Link to={e.sent ? '/enquiries?box=sent' : '/enquiries'} className="back-link">‹ Enquiries</Link>
      <h1>{e.subject}</h1>
      <p className="muted">{[`${e.sent ? 'To' : 'From'} ${e.otherName}`, e.place, e.neededFrom && `from ${formatDay(e.neededFrom)}`].filter(Boolean).join(' · ')}</p>
      {e.sent && (e.listStatus
        ? <p><Link to={`/subcontractors/${e.otherId}`}>Open in my subcontractors</Link></p>
        : <button type="button" className="btn btn--secondary" disabled={busy} onClick={add}>Add to my subcontractors</button>)}
      <ol className="chat" aria-label="Messages">
        {messages.map((m) => (
          <li key={m.id} className="chat__item">
            <div className={`chat__bubble${m.mine ? ' is-mine' : ''}`}>
              <p>{m.body}</p>
              <span className="small">{m.mine ? m.authorName : e.otherName}, {formatDay(dayBox(new Date(m.at)))}, {timeText(m.at)}</span>
            </div>
          </li>
        ))}
      </ol>
      {e.closed && <div className="info-box"><p>{e.closedByUs ? 'You closed this enquiry.' : `${e.otherName} closed this enquiry.`}</p></div>}
      {!e.closed && (
        <>
          <form className="card" onSubmit={send}>
            <Field id="message" label="Message" as="textarea" rows={3} maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} />
            <button type="submit" className="btn btn--primary btn--block" disabled={busy || !text.trim()}>Send</button>
          </form>
          {!closing && <button type="button" className="btn btn--secondary btn--block" onClick={() => setClosing(true)}>Close this enquiry</button>}
          {closing && (
            <div className="card confirm">
              <strong>Close this enquiry?</strong>
              <p className="muted">Nobody can write here any more, and this can&apos;t be undone.{!e.sent && ` ${e.otherName} can't send you a new enquiry for 30 days.`}</p>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setClosing(false)}>Cancel</button>
                <button type="button" className="btn btn--danger" disabled={busy} onClick={close}>Yes, close it</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
