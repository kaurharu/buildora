// The order email (UI Design 7.16): written by Buildora, edited and sent by the person
import { useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

function EmailForm({ id, order, connection, email }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState(email);
  const [remind, setRemind] = useState(true);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState('');
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const canSend = connection?.status === 'active';

  async function run(name, action) {
    setBusy(name);
    setErrors({});
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy('');
    }
  }

  const send = () => run('send', async () => {
    await api(`/api/v1/orders/${id}/send`, { method: 'POST', body: { ...form, remind } });
    toast(`${order.number} sent to ${form.to}`);
    navigate(`/orders/${id}`, { replace: true });
  });
  const save = () => run('save', async () => {
    await api(`/api/v1/orders/${id}/email`, { method: 'PUT', body: form });
    toast('Email draft saved');
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); send(); }} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <div className="field">
          <span className="field-title">From</span>
          {canSend ? <span>{connection.email}</span> : (
            <>
              <p className="warn-text">{connection ? `Buildora has lost access to ${connection.email}.` : 'Connect your mailbox to send this order.'}</p>
              <Link className="btn btn--secondary" to="/settings/email">{connection ? 'Connect again' : 'Connect your mailbox'}</Link>
            </>
          )}
        </div>
        <Field {...field('to')} label="To" type="email" inputMode="email" autoComplete="off" />
        <Field {...field('subject')} label="Subject" />
        <Field {...field('body')} label="Message" as="textarea" rows={16} />
        <div className="field">
          <span className="field-title">Attachment</span>
          <button type="button" className="filter" disabled={busy !== ''} onClick={() => run('pdf', () => downloadFile(`/api/v1/orders/${id}/pdf`, `${order.number}.pdf`))}>
            {order.number}.pdf
          </button>
        </div>
        <label className="check">
          <input type="checkbox" checked={remind} onChange={(e) => setRemind(e.target.checked)} />
          Send one reminder if there is no reply in 2 days
        </label>
      </section>
      <button className="btn btn--primary btn--block" type="submit" disabled={busy !== '' || !canSend}>{busy === 'send' ? 'Sending…' : 'Send order'}</button>
      <button className="btn btn--secondary btn--block" type="button" disabled={busy !== ''} onClick={save}>Save draft</button>
    </form>
  );
}

export default function OrderEmailPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => api(`/api/v1/orders/${id}/email`), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  if (data.order.status !== 'draft') return <Navigate to={`/orders/${id}`} replace />;
  return (
    <div className="screen narrow">
      <Link to={`/orders/${id}`} className="back-link">‹ {data.order.number}</Link>
      <h1>Email to supplier</h1>
      <EmailForm key={id} id={id} {...data} />
    </div>
  );
}
