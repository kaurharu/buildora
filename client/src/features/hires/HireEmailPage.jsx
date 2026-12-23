// Ask the hire company for a price (G4): written by Buildora, edited and sent by the person
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';

function EmailForm({ id, connection, email }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(email);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const canSend = connection?.status === 'active';

  async function run(path, body, text) {
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      await api(`/api/v1/hires/${id}/${path}`, { method: 'POST', body });
      toast(text);
      navigate(`/hires/${id}`, { replace: true });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); run('send', form, `Sent to ${form.to}`); }} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        {!canSend && <p className="warn-text">To send this from Buildora, <Link to="/settings/email">connect your mailbox</Link>. Or send it yourself and click the button below.</p>}
        {canSend && <p className="muted">From {connection.email}</p>}
        <Field {...field('to')} label="To" type="email" autoComplete="off" />
        <Field {...field('subject')} label="Subject" />
        <Field {...field('body')} label="Message" as="textarea" rows={14} />
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={busy || !canSend}>{busy ? 'One moment…' : 'Send request'}</button>
      <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => run('asked', undefined, 'Saved')}>I asked them myself</button>
    </form>
  );
}

export default function HireEmailPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/hires/${id}/email`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  if (data.hire.status !== 'draft') return <Navigate to={`/hires/${id}`} replace />;
  return (
    <div className="screen narrow">
      <Link to={`/hires/${id}`} className="back-link">‹ {data.hire.machine}</Link>
      <h1>Ask for a price</h1>
      <EmailForm id={id} {...data} />
    </div>
  );
}
