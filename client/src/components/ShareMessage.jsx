// Tell someone about a document: opens their email or text app with the message ready, or copies it
import { useToast } from './Toast.jsx';
import { mailtoLink, smsLink } from '../features/invitation/InvitationPage.jsx';

export default function ShareMessage({ email, phone, subject, message }) {
  const toast = useToast();
  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast('Copied');
    } catch {
      toast('Copy did not work on this device.');
    }
  }
  return (
    <div className="share-grid">
      <a className="btn btn--secondary" href={mailtoLink({ email, subject, message })}>Email</a>
      {phone && <a className="btn btn--secondary" href={smsLink({ phone, message })}>Text</a>}
      <button type="button" className="btn btn--secondary" onClick={copy}>Copy</button>
    </div>
  );
}
