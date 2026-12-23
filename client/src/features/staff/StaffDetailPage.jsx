// One staff member: edit, change role (owner only), deactivate, reactivate, reset password (FR-USR-03 to 05)
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { StaffEmergencyContacts } from '../../pages/ProfileTabs.jsx';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import AccessTicks from './AccessTicks.jsx';
import { STAFF_ROLE_LABELS, staffRoleLabel } from './roles.js';

// What this Admin or supervisor can open. The owner ticks it; an Admin who manages staff only sees it.
function Access({ person, canChange, onSaved }) {
  const toast = useToast();
  const [areas, setAreas] = useState(person.areas);
  const [orderIds, setOrderIds] = useState(() => (person.projects ?? []).filter((p) => p.canSeeOrders).map((p) => p.id));
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setMessage(null);
    setBusy(true);
    try {
      onSaved(await api(`/api/v1/users/${person.id}/access`, { method: 'PUT', body: { areas, orderProjectIds: orderIds } }));
      toast('Access saved');
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card" onSubmit={save}>
      <h2 className="card__title">What can they open?</h2>
      <p className="muted small">{canChange ? 'Only what you tick is in their menu. A change counts straight away.' : 'Only the business owner can change this.'}</p>
      <ErrorBox title={message} />
      <AccessTicks role={person.role} areas={areas} onAreas={setAreas} projects={person.projects} orderIds={orderIds} onOrderIds={setOrderIds} disabled={!canChange} />
      {canChange && <button className="btn btn--primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save access'}</button>}
    </form>
  );
}

export default function StaffDetailPage() {
  const { id } = useParams();
  const { user: me } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/users/${id}`), [id]);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (data) setForm({ fullName: data.user.fullName, phone: data.user.phone || '', role: data.user.role, employeeType: data.user.employeeType || 'tfn' });
  }, [data]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data || !form) return <div className="screen"><p className="muted">Loading…</p></div>;
  const u = data.user;
  const isOwner = me.role === 'owner';
  const canManage = isOwner || !['owner', 'office_admin'].includes(u.role);
  const isMe = u.id === me.id;
  const locked = u.sharedLogin && !isMe; // they work for another business too

  async function run(fn, done) {
    setMessage(null);
    try {
      const res = await fn();
      if (res?.user) setData({ user: res.user });
      if (done) toast(done);
      return res;
    } catch (err) {
      setMessage(err.fields ? Object.values(err.fields)[0] : err.message);
      return null;
    }
  }

  const save = (e) => {
    e.preventDefault();
    const body = { fullName: form.fullName, phone: form.phone };
    if (isOwner) Object.assign(body, { role: form.role, employeeType: form.role === 'employee' ? form.employeeType : undefined });
    run(() => api(`/api/v1/users/${id}`, { method: 'PATCH', body }), 'Saved');
  };

  const reset = async () => {
    const res = await run(() => api(`/api/v1/users/${id}/reset-password`, { method: 'POST' }));
    if (res) {
      navigate('/invitation', {
        state: { invitation: res.invitation, person: res.user, roleLabel: staffRoleLabel(res.user), title: 'New starting password', backTo: `/users/${id}`, backLabel: 'Back to staff member' },
      });
    }
  };

  return (
    <div className="screen narrow">
      <Link to="/users" className="back-link">‹ Staff</Link>
      <div className="screen__head">
        <h1>{u.fullName}</h1>
        <StatusChip status={u.status} />
      </div>
      <p className="muted">{staffRoleLabel(u)} · {u.email}</p>
      <ErrorBox title={message} />

      <form className="card" onSubmit={save} noValidate>
        <Field id="fullName" label="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} disabled={!canManage || locked} />
        <Field id="phone" label="Mobile" optional type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} disabled={!canManage || locked} />
        {isOwner && !isMe && (
          <div className="field">
            <label htmlFor="role">Role</label>
            <select id="role" className="select select--block" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.entries(STAFF_ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        )}
        {isOwner && form.role === 'employee' && (
          <div className="field">
            <label htmlFor="employeeType">Employee type</label>
            <select id="employeeType" className="select select--block" value={form.employeeType} onChange={(e) => setForm({ ...form, employeeType: e.target.value })}>
              <option value="tfn">TFN (on payroll)</option>
              <option value="abn">ABN (invoices you)</option>
            </select>
          </div>
        )}
        {locked && <p className="muted small">{u.preferredName || u.fullName} also uses this login outside your business. Only they can change their name, mobile and password. If they forget the password, Buildora can reset it.</p>}
        {canManage && <button className="btn btn--primary" type="submit">Save changes</button>}
      </form>

      {u.areas && !isMe && <Access key={`${u.id}:${u.role}`} person={u} canChange={isOwner} onSaved={setData} />}

      <StaffEmergencyContacts userId={id} />

      {!canManage && <p className="muted">Only the business owner can change Office Admin and owner logins.</p>}
      {canManage && !isMe && (
        <>
          {u.status === 'active' && !locked && (
            <button type="button" className="btn btn--secondary btn--block" onClick={reset}>Reset password and share again</button>
          )}
          {u.status === 'active' ? (
            <button type="button" className="btn btn--danger btn--block" onClick={() => run(() => api(`/api/v1/users/${id}/deactivate`, { method: 'POST' }), 'Login deactivated')}>
              Deactivate login
            </button>
          ) : (
            <button type="button" className="btn btn--primary btn--block" onClick={() => run(() => api(`/api/v1/users/${id}/reactivate`, { method: 'POST' }), 'Login reactivated')}>
              Reactivate login
            </button>
          )}
          <p className="muted small">A deactivated login cannot sign in. Their records stay.</p>
        </>
      )}
    </div>
  );
}
