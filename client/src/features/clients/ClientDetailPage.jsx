// One client: details, projects and portal access, reset password
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import AddressField from '../../components/AddressField.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { may } from '../../config/access.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import LinkProject from './LinkProject.jsx';
import { ACCESS_LABELS } from './ClientsPage.jsx';

export default function ClientDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { data, error, setData } = useLoad(() => api(`/api/v1/clients/${id}`), [id]);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (data) {
      const c = data.client;
      setForm({ fullName: c.fullName, phone: c.phone || '', postalAddress: c.postalAddress || '', notes: c.notes || '' });
    }
    // Only when another client opens: linking a project must not undo what is typed in the form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.client.id]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data || !form) return <div className="screen"><p className="muted">Loading…</p></div>;
  const c = data.client;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setMessage(null);
    try {
      setData(await api(`/api/v1/clients/${id}`, { method: 'PATCH', body: form }));
      toast('Saved');
    } catch (err) {
      setMessage(err.fields ? Object.values(err.fields)[0] : err.message);
    }
  }

  async function refreshProjects() {
    setData(await api(`/api/v1/clients/${id}`));
  }

  async function reset() {
    const res = await api(`/api/v1/clients/${id}/reset-password`, { method: 'POST' });
    navigate('/invitation', {
      state: { invitation: res.invitation, person: res.client, roleLabel: 'Client', title: 'New starting password', backTo: `/clients/${id}`, backLabel: 'Back to client' },
    });
  }

  return (
    <div className="screen narrow">
      <Link to="/clients" className="back-link">‹ Clients</Link>
      <h1>{c.fullName}</h1>
      <p className="muted">{c.email} · {ACCESS_LABELS[c.portalAccess]}</p>
      <ErrorBox title={message} />

      <section className="card">
        <h2 className="card__title">Projects</h2>
        {c.projects.length === 0 ? (
          <p className="muted">Not linked to a project yet.</p>
        ) : (
          <ul className="sample-list">
            {c.projects.map((p) => (
              <li key={p.id} className="sample-list__row">
                <Link to={`/projects/${p.id}`}>{p.name}</Link>
                <span className="chip">{p.access === 'active' ? 'Portal active' : 'Archived'}</span>
              </li>
            ))}
          </ul>
        )}
        {may(user, 'projects') && <LinkProject key={id} client={c} onLinked={refreshProjects} />}
      </section>

      <form className="card" onSubmit={save} noValidate>
        <Field id="fullName" label="Full name" value={form.fullName} onChange={set('fullName')} />
        <Field id="phone" label="Mobile" optional type="tel" value={form.phone} onChange={set('phone')} />
        <AddressField id="postalAddress" label="Postal address" optional value={form.postalAddress}
          onText={(postalAddress) => setForm((f) => ({ ...f, postalAddress }))} onPick={(a) => setForm((f) => ({ ...f, postalAddress: a.label }))} />
        <Field id="notes" label="Notes" optional as="textarea" rows={3} value={form.notes} onChange={set('notes')} />
        <button className="btn btn--primary" type="submit">Save changes</button>
      </form>
      <button type="button" className="btn btn--secondary btn--block" onClick={reset}>Reset password and share again</button>
    </div>
  );
}
