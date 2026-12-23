// The Platform Admin gives a person a new starting password. Needed for people who work for several businesses.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function reset(e) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const { invitation, person } = await api('/api/v1/admin/reset-password', { method: 'POST', body: { email } });
      navigate('/invitation', { state: { invitation, person, roleLabel: 'Login', title: 'New starting password', backTo: '/admin', backLabel: 'Back to the dashboard' } });
    } catch (err) {
      if (err.fields?.email) setError(err.fields.email);
      else setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <h1>Reset a password</h1>
      <p className="muted">For someone who works for several businesses and forgot the password. Their own employers can&apos;t reset it.</p>
      <div className="info-box">First make sure that you are really talking to this person, for example by calling the mobile number you already know.</div>
      <form className="card" onSubmit={reset} noValidate>
        <ErrorBox title={message} />
        <Field id="email" label="Email of the person" type="email" value={email} error={error} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'Make a new starting password'}</button>
      </form>
    </div>
  );
}
