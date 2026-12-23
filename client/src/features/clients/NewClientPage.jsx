// Add client and issue a login (FR-CLI-01)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import AddressField from '../../components/AddressField.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

export default function NewClientPage() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', postalAddress: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const res = await api('/api/v1/clients', { method: 'POST', body: form });
      navigate('/invitation', {
        replace: true,
        state: { invitation: res.invitation, person: res.client, roleLabel: 'Client', backTo: `/clients/${res.client.id}`, backLabel: 'Back to client' },
      });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/clients" className="back-link">‹ Clients</Link>
      <h1>Add client</h1>
      <form onSubmit={handleSubmit} noValidate>
        <ErrorBox title={message} />
        <Field id="fullName" label="Full name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} autoComplete="off" />
        <Field id="email" label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} hint="They sign in with this email" autoComplete="off" />
        <Field id="phone" label="Mobile" optional type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} />
        <AddressField id="postalAddress" label="Postal address" optional value={form.postalAddress} error={errors.postalAddress}
          onText={(postalAddress) => setForm((f) => ({ ...f, postalAddress }))} onPick={(a) => setForm((f) => ({ ...f, postalAddress: a.label }))} />
        <Field id="notes" label="Notes" optional as="textarea" rows={3} value={form.notes} onChange={set('notes')} error={errors.notes} />
        <p className="muted small">The client sees only their own project's progress: no costs, and no staff details except the supervisor's name.</p>
        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create client login'}</button>
      </form>
    </div>
  );
}
