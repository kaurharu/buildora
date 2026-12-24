// One employee: job details, the Job Ready Program flag and pay rates (3.1, 3.2, 3.3, F8).
// The owner edits; the Office Admin only reads. The employee never sees this screen.
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import JobRolePicker from '../../components/JobRolePicker.jsx';
import Field from '../../components/Field.jsx';
import StatusChip from '../../components/StatusChip.jsx';
import { formatDay } from '../projects/labels.js';
import { money } from '../materials/money.js';
import LeaveBalanceCard from '../leave/LeaveBalanceCard.jsx';
import PersonDocuments from '../documents/PersonDocuments.jsx';
import { BASIS_LABELS, TAX_LABELS, workerType } from './labels.js';

const EMPTY_RATE = { hourlyRate: '', effectiveFrom: '' };

export default function EmployeePage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const url = `/api/v1/employees/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [form, setForm] = useState(null);
  const [rate, setRate] = useState(EMPTY_RATE);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  // Filled once per person, so saving a pay rate never wipes details still being typed
  const loadedId = data?.employee.id;
  useEffect(() => {
    if (!loadedId) return;
    const { jobTitle, jobRoles, startedOn, employmentBasis, taxScale, extraTax, superFund, jobReady } = data.employee;
    setForm({ jobTitle: jobTitle || '', jobRoles: jobRoles || [], startedOn: startedOn || '', employmentBasis: employmentBasis || '', taxScale: taxScale || '', extraTax: String(extraTax || ''), superFund: superFund || '', jobReady });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data || !form) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { employee, rates } = data;
  const isOwner = user.role === 'owner';
  const isAbn = employee.employeeType === 'abn';
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function send(path, options, done) {
    setErrors({});
    setBusy(true);
    try {
      setData(await api(`${url}${path}`, options));
      toast(done);
      return true;
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else toast(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const saveRecord = (e) => {
    e.preventDefault();
    send('', { method: 'PUT', body: form }, 'Saved');
  };
  const saveRate = async (e) => {
    e.preventDefault();
    if (await send('/rates', { method: 'POST', body: rate }, 'Pay rate saved')) setRate(EMPTY_RATE);
  };

  return (
    <div className="screen narrow">
      <Link to="/employees" className="back-link">‹ Employees</Link>
      <div className="screen__head">
        <h1>{employee.fullName}</h1>
        {employee.status !== 'active' && <StatusChip status={employee.status} />}
      </div>
      <p className="muted">
        {workerType(employee)} · {isAbn ? 'invoices you' : 'on payroll'} · <Link to={`/users/${id}`}>Login and contact details</Link>
      </p>

      <section className="card">
        <h2 className="card__title">Pay rate</h2>
        {rates.current ? (
          <p><strong>{money(rates.current.hourlyRate)} an hour</strong> <span className="muted small">since {formatDay(rates.current.effectiveFrom)}</span></p>
        ) : (
          <p>No pay rate yet</p>
        )}
        {rates.upcoming.map((r) => (
          <p key={r.id}>
            Changes to <strong>{money(r.hourlyRate)}</strong> on {formatDay(r.effectiveFrom)}{' '}
            {isOwner && (
              <button type="button" className="link-button small" disabled={busy} aria-label={`Remove ${money(r.hourlyRate)} from ${formatDay(r.effectiveFrom)}`}
                onClick={() => send(`/rates/${r.id}`, { method: 'DELETE' }, 'Removed')}>Remove</button>
            )}
          </p>
        ))}
        {rates.earlier.map((r) => <p key={r.id} className="muted small">Before: {money(r.hourlyRate)} from {formatDay(r.effectiveFrom)}</p>)}
        {isOwner && (
          <form onSubmit={saveRate} noValidate>
            <Field id="hourlyRate" label="New hourly rate" inputMode="decimal" autoComplete="off" value={rate.hourlyRate} error={errors.hourlyRate}
              onChange={(e) => setRate({ ...rate, hourlyRate: e.target.value })} hint={isAbn ? 'In dollars, without GST' : 'In dollars, before tax and without super'} />
            <Field id="effectiveFrom" label="First day" type="date" value={rate.effectiveFrom} error={errors.effectiveFrom}
              onChange={(e) => setRate({ ...rate, effectiveFrom: e.target.value })} hint="Use the same first day again to correct a mistake" />
            <button className="btn btn--primary" type="submit" disabled={busy}>Save pay rate</button>
          </form>
        )}
      </section>

      {isOwner ? (
        <form className="card" onSubmit={saveRecord} noValidate>
          <h2 className="card__title">Job details</h2>
          <Field id="jobTitle" label="Job title" optional autoComplete="off" value={form.jobTitle} onChange={set('jobTitle')} error={errors.jobTitle} hint="For example Carpenter" />
          <JobRolePicker value={form.jobRoles} onChange={(jobRoles) => setForm((f) => ({ ...f, jobRoles }))} error={errors.jobRoles} />
          <Field id="startedOn" label="Started on" optional type="date" value={form.startedOn} onChange={set('startedOn')} error={errors.startedOn} />
          {!isAbn && (
            <div className="field">
              <label htmlFor="employmentBasis">Works <span className="muted">(optional)</span></label>
              <select id="employmentBasis" className="select select--block" value={form.employmentBasis} onChange={set('employmentBasis')}>
                <option value="">Choose…</option>
                {Object.entries(BASIS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {errors.employmentBasis && <p className="field__error">{errors.employmentBasis}</p>}
            </div>
          )}
          {!isAbn && (
            <>
              <div className="field">
                <label htmlFor="taxScale">Tax <span className="muted">(needed for payroll)</span></label>
                <select id="taxScale" className="select select--block" value={form.taxScale} onChange={set('taxScale')}>
                  <option value="">Choose…</option>
                  {Object.entries(TAX_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {errors.taxScale ? <p className="field__error">{errors.taxScale}</p> : <p className="field__hint">It is on their TFN declaration. Never type the TFN itself into Buildora.</p>}
              </div>
              <Field id="extraTax" label="Extra tax a week" optional inputMode="numeric" autoComplete="off" value={form.extraTax} onChange={set('extraTax')} error={errors.extraTax} hint="In whole dollars, only if they asked you in writing" />
              <Field id="superFund" label="Super fund" optional autoComplete="off" maxLength={100} value={form.superFund} onChange={set('superFund')} error={errors.superFund} hint="The name goes on their payslip, for example Cbus" />
            </>
          )}
          <label className="check">
            <input type="checkbox" checked={form.jobReady} onChange={(e) => setForm({ ...form, jobReady: e.target.checked })} />
            Job Ready Program
          </label>
          <p className="field__hint">Only you and your Office Admin see this. Nothing changes on the employee’s screens.</p>
          <button className="btn btn--primary btn--block" type="submit" disabled={busy}>Save job details</button>
        </form>
      ) : (
        <section className="card">
          <h2 className="card__title">Job details</h2>
          <p>Job title: {employee.jobTitle || 'Not filled in'}</p>
          <p>Job roles: {employee.jobRoles?.join(', ') || 'Not filled in'}</p>
          <p>Started on: {formatDay(employee.startedOn) || 'Not filled in'}</p>
          {!isAbn && <p>Works: {BASIS_LABELS[employee.employmentBasis] || 'Not filled in'}</p>}
          {!isAbn && <p>Tax: {TAX_LABELS[employee.taxScale] || 'Not filled in'}</p>}
          {!isAbn && <p>Super fund: {employee.superFund || 'Not filled in'}</p>}
          <p>Job Ready Program: {employee.jobReady ? 'Yes' : 'No'}</p>
          <p className="muted small">Only the business owner can change pay rates and job details.</p>
        </section>
      )}
      {!isAbn && <LeaveBalanceCard key={employee.employmentBasis} userId={id} canEdit={isOwner} />}
      <PersonDocuments userId={id} />
    </div>
  );
}
