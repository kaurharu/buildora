// "User added" screen (FR-AUTH-11): Share, Email, Text message and Copy.
// The starting password exists only in this message; it is never stored in the browser.
import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useToast } from '../../components/Toast.jsx';

export function mailtoLink({ email, subject, message }) {
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
}

// "?&body=" works on both iPhone and Android messages apps
export function smsLink({ phone, message }) {
  const number = (phone || '').replace(/[^\d+]/g, '');
  return `sms:${number}?&body=${encodeURIComponent(message)}`;
}

export default function InvitationPage() {
  const { state } = useLocation();
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  if (!state?.invitation) return <Navigate to="/" replace />;

  const { invitation, person, roleLabel, backTo, backLabel, title = 'User added', note = 'The starting password is shown only on this screen. Reset it later to share a new one.' } = state;

  async function copy() {
    try {
      await navigator.clipboard.writeText(invitation.message);
      setCopied(true);
      toast('Copied');
    } catch {
      toast('Copy did not work. Select the message and copy it.');
    }
  }

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: invitation.subject, text: invitation.message });
      } catch {
        // The user closed the share sheet: nothing to do
      }
    } else {
      await copy();
    }
  }

  return (
    <div className="screen narrow">
      <div className="added">
        <div className="added__tick" aria-hidden="true">✓</div>
        <span className="added__label">{title}</span>
        <h1>{person.fullName}</h1>
        <p className="muted">
          {roleLabel} · {person.email}
        </p>
      </div>

      <pre className="invite-message" data-testid="invite-message">{invitation.message}</pre>

      <div className="share-grid">
        <button type="button" className="btn btn--primary" onClick={share}>Share</button>
        <a className="btn btn--secondary" href={mailtoLink(invitation)}>Email</a>
        <a className="btn btn--secondary" href={smsLink({ phone: invitation.phone, message: invitation.message })}>Text message</a>
        <button type="button" className="btn btn--secondary" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
      </div>

      <p className="muted center-text">Your email or messages app opens with the message ready. Press Send there.</p>
      <p className="warn-text center-text">
        {note}
      </p>
      <Link className="btn btn--link btn--block" to={backTo || '/'}>{backLabel || 'Done'}</Link>
    </div>
  );
}
