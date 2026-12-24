// Add staff login (FR-USR-01, FR-AUTH-08)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import { startTicks } from '../../config/access.js';
import JobRolePicker from '../../components/JobRolePicker.jsx';
import AccessTicks from './AccessTicks.jsx';
import { creatableRoles, STAFF_ROLE_LABELS, staffRoleLabel } from './roles.js';

export default function NewStaffPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const roles = creatableRoles(user.role);
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', role: 'employee', employeeType: 'tfn', temporaryPassword: '' });
  const [areas, setAreas] = useState([]);
  const [jobRoles, setJobRoles] = useState([]);
  const [ownPassword, setOwnPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // Only the employer chooses what an Admin or a supervisor can open
  const ticks = user.role === 'owner' && ['office_admin', 'supervisor'].includes(form.role);
  const chooseRole = (e) => { set('role')(e); setAreas(startTicks(e.target.value)); };

  async function handleSubmit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const body = {
        fullName: form.fullName, email: form.email, phone: form.phone, role: form.role,
        employeeType: form.role === 'employee' ? form.employeeType : undefined,
        areas: ticks ? areas : undefined,
        jobRoles: form.role === 'office_admin' ? undefined : jobRoles,
        temporaryPassword: ownPassword ? form.temporaryPassword : undefined,
      };
      const res = await api('/api/v1/users', { method: 'POST', body });
      navigate('/invitation', {
        replace: true,
        // Someone with a Buildora login of their own joins only after they typed the code from the message
        state: res.waiting ? {
          invitation: res.invitation, person: { fullName: form.fullName, email: form.email }, roleLabel: staffRoleLabel(form), title: 'Has a login already',
          note: 'They keep their own password. They join your team after they type the code from this message. The code is shown only on this screen.', backTo: '/users', backLabel: 'Back to staff list',
        } : { invitation: res.invitation, person: res.user, roleLabel: staffRoleLabel(res.user), backTo: '/users', backLabel: 'Back to staff list' },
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
      <Link to="/users" className="back-link">‹ Staff</Link>
      <h1>Add staff</h1>
      <form onSubmit={handleSubmit} noValidate>
        <ErrorBox title={message} />
        <Field id="fullName" label="Full name" value={form.fullName} onChange={set('fullName')} error={errors.fullName} autoComplete="off" />
        <Field id="email" label="Email" type="email" value={form.email} onChange={set('email')} error={errors.email} hint="They sign in with this email" autoComplete="off" />
        <Field id="phone" label="Mobile" optional type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} hint="Used by the Text message button" />

        <fieldset className="field">
          <legend>Role</legend>
          <div className="radio-cards">
            {roles.map((r) => (
              <label key={r} className={form.role === r ? 'radio-card is-on' : 'radio-card'}>
                <input type="radio" name="role" value={r} checked={form.role === r} onChange={chooseRole} />
                {STAFF_ROLE_LABELS[r]}
              </label>
            ))}
          </div>
          {user.role !== 'owner' && <p className="field__hint">Only the business owner can add Office Admins.</p>}
          {errors.role && <p className="field__error">{errors.role}</p>}
        </fieldset>

        {form.role === 'employee' && (
          <fieldset className="field">
            <legend>Employee type</legend>
            <div className="radio-cards">
              {[['tfn', 'TFN (on payroll)'], ['abn', 'ABN (invoices you)']].map(([v, l]) => (
                <label key={v} className={form.employeeType === v ? 'radio-card is-on' : 'radio-card'}>
                  <input type="radio" name="employeeType" value={v} checked={form.employeeType === v} onChange={set('employeeType')} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {form.role !== 'office_admin' && <JobRolePicker value={jobRoles} onChange={setJobRoles} error={errors.jobRoles} />}

        {ticks && (
          <section className="card">
            <h2 className="card__title">What can they open?</h2>
            <p className="muted small">Tick what this person needs. You can change it at any time on their staff page.</p>
            <AccessTicks role={form.role} areas={areas} onAreas={setAreas} />
          </section>
        )}

        <label className="check">
          <input type="checkbox" checked={ownPassword} onChange={(e) => setOwnPassword(e.target.checked)} />
          Type the starting password myself
        </label>
        {ownPassword && (
          <Field id="temporaryPassword" label="Starting password" value={form.temporaryPassword} onChange={set('temporaryPassword')} error={errors.temporaryPassword} hint="At least 8 characters, with a letter and a number" autoComplete="off" />
        )}
        <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create login'}</button>
      </form>
    </div>
  );
}
