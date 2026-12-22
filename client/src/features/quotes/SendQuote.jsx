// Where a quote stands with the client: send it, tell them about it, or take it back to change it
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { mailtoLink, smsLink } from '../invitation/InvitationPage.jsx';
import { formatDay } from '../projects/labels.js';
import { localDay } from './quoteText.js';

export default function SendQuote({ quote: q, onChange }) {
  const toast = useToast();
  const { user } = useAuth();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(action) {
    setBusy(true);
    try {
      onChange((await api(`/api/v1/quotes/${q.id}/${action}`, { method: 'POST' })).quote);
      setAsking(false);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (q.status === 'draft') {
    if (!asking) return <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking(true)}>Send to client</button>;
    return (
      <div className="card">
        <p>Send {q.number} to {q.clientName}? They can then accept it in Buildora.</p>
        <div className="row">
          <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Not yet</button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={() => act('send')}>Yes, send</button>
        </div>
      </div>
    );
  }
  if (q.status === 'accepted') {
    return (
      <div className="card">
        <strong>{q.clientName} accepted this quote on {localDay(q.decidedAt)}</strong>
        {q.projectId ? (
          <>
            <p className="muted">The project was created with this client, the dates and the budget.</p>
            <div className="share-grid">
              <Link className="btn btn--primary" to={`/projects/${q.projectId}`}>Project</Link>
              <Link className="btn btn--secondary" to={`/budgets?project=${q.projectId}`}>Budget</Link>
            </div>
          </>
        ) : (
          <>
            <p className="muted">It has no project yet.</p>
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => act('project')}>Create project</button>
          </>
        )}
      </div>
    );
  }

  const takeBack = <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => act('take-back')}>Take back to change it</button>;
  if (q.status === 'declined') {
    return (
      <div className="card">
        <strong>{q.clientName} declined this quote on {localDay(q.decidedAt)}</strong>
        <p className="muted">{q.declineReason ? `“${q.declineReason}”` : 'No reason given.'}</p>
        {takeBack}
      </div>
    );
  }

  const message = `Hi ${q.clientName.split(' ')[0]},\n\nYour quote ${q.number} for ${q.title} is ready in Buildora. You can read it and accept it until ${formatDay(q.validUntil)}:\n${window.location.origin}/quotes/${q.id}\n\nRegards,\n${user.fullName}\n${user.tenant?.businessName || ''}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast('Copied');
    } catch {
      toast('Copy did not work on this device.');
    }
  }
  return (
    <div className="card">
      <strong>{q.expired ? `Expired on ${formatDay(q.validUntil)} without an answer` : `Waiting for ${q.clientName}`}</strong>
      {q.expired
        ? <p className="muted">Take it back, choose a later date and send it again.</p>
        : (
          <>
            <p className="muted">They have a notification in Buildora. You can also send them a message with the link.</p>
            <div className="share-grid">
              <a className="btn btn--secondary" href={mailtoLink({ email: q.clientEmail, subject: `Quote ${q.number}: ${q.title}`, message })}>Email</a>
              {q.clientPhone && <a className="btn btn--secondary" href={smsLink({ phone: q.clientPhone, message })}>Text</a>}
              <button type="button" className="btn btn--secondary" onClick={copy}>Copy</button>
            </div>
          </>
        )}
      {takeBack}
    </div>
  );
}
