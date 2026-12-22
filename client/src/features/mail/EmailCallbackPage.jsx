// Google or Microsoft sends the person back here with a one-time code
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

export default function EmailCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [message, setMessage] = useState(null);
  const sent = useRef(false); // the code works once, and React runs effects twice in development

  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state) {
      setMessage(params.get('error') === 'access_denied' ? 'You cancelled, so no mailbox was connected.' : 'The sign-in did not finish.');
      return;
    }
    api('/api/v1/mail-connections/finish', { method: 'POST', body: { code, state } })
      .then(({ connection }) => {
        toast(`${connection.email} connected`);
        navigate('/settings/email', { replace: true });
      })
      .catch((err) => setMessage(err.message));
  }, [params, navigate, toast]);

  return (
    <div className="screen narrow">
      <h1>Email account</h1>
      {message ? (
        <>
          <ErrorBox title={message} />
          <Link className="btn btn--primary btn--block" to="/settings/email" replace>Back to Email account</Link>
        </>
      ) : <p className="muted">Connecting your mailbox…</p>}
    </div>
  );
}
