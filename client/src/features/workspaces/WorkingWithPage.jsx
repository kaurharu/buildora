// "Working with" (A5): all businesses and roles of this login, and invitations of new ones
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { staffRoleLabel } from '../staff/roles.js';

const roleText = (m) => (m.role === 'client' ? 'Client' : staffRoleLabel(m));

function Invitation({ invitation, onDone }) {
  const toast = useToast();
  const asClient = invitation.role === 'client';
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  async function send(step, body, done) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const data = await api(`/api/v1/auth/team-invitations/${invitation.id}/${step}`, { method: 'POST', body });
      toast(done);
      onDone(data);
    } catch (err) {
      if (err.fields?.code) setError(err.fields.code);
      else setMessage(err.message);
      setBusy(false);
    }
  }
  const join = (e) => { e.preventDefault(); send('accept', { code }, `You joined ${invitation.businessName}`); };
  return (
    <form className="card" onSubmit={join} noValidate>
      <h2 className="card__title">{invitation.businessName} wants to add you</h2>
      <p className="muted">{asClient ? 'As their client. You will follow your project there.' : `As ${roleText(invitation)}. They will see your name, contact details, personal licences and emergency contacts.`}</p>
      <ErrorBox title={message} />
      <Field id={`code-${invitation.id}`} label={asClient ? 'Starting password from their message' : 'Code from their message'} value={code} error={error} maxLength={100} autoComplete="off" autoCapitalize={asClient ? 'none' : 'characters'} onChange={(e) => setCode(e.target.value)} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>Join</button>
      {!asClient && <button type="button" className="btn btn--link btn--block" disabled={busy} onClick={() => send('decline', undefined, 'You said no')}>No, thanks</button>}
    </form>
  );
}

export default function WorkingWithPage() {
  const { switchWorkspace } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api('/api/v1/auth/workspaces'), []);
  const [busy, setBusy] = useState(false);

  async function open(b) {
    setBusy(true);
    try {
      await switchWorkspace(b.tenantId, b.role === 'client');
      toast(b.role === 'client' ? `You are now a client of ${b.businessName}` : `You are now working with ${b.businessName}`);
      navigate('/', { replace: true });
    } catch (err) {
      toast(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <h1>Working with</h1>
      <p className="muted">Choose the business you want to see. Each one has its own projects and messages.</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.invitations.map((i) => <Invitation key={i.id} invitation={i} onDone={setData} />)}
      <ul className="list">
        {data?.items.map((b) => {
          const text = (
            <>
              <span className="list-card__main">
                <strong>{b.businessName}</strong>
                <span className="muted">{roleText(b)}</span>
                {!b.isCurrent && b.unread > 0 && <span className="small">{b.unread} new {b.unread === 1 ? 'notification' : 'notifications'}</span>}
              </span>
              <span className={`status-chip status-chip--${b.isCurrent ? 'active' : 'archived'}`}>{b.isCurrent ? 'You are here' : 'Open'}</span>
            </>
          );
          return <li key={`${b.tenantId}:${b.role}`}>{b.isCurrent ? <div className="list-card">{text}</div> : <button type="button" className="list-card list-card--button" disabled={busy} onClick={() => open(b)}>{text}</button>}</li>;
        })}
      </ul>
    </div>
  );
}
