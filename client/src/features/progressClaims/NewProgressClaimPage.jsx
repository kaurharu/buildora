// Ask for the part of the price that is done, or for the retention at the end (H4)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import ClaimSums from './ClaimSums.jsx';
import { estimate } from './claimText.js';

function ClaimForm({ data, defaults }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { job, summary, next } = data;
  const [form, setForm] = useState({ percentDone: '', dueOn: defaults.dueOn, paymentDetails: defaults.paymentDetails, note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const claim = estimate({ kind: next.kind, summary, percent: form.percentDone, gstRate: defaults.gstRate, expenses: next.expenses });
  const ready = Number(next.kind === 'progress' ? claim.workAmount : claim.subtotal) > 0;
  const donePercent = Math.round((summary.claimed * 1000) / summary.price) / 10;

  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (!ready) {
      setErrors({ percentDone: donePercent > 0 ? `Enter more than ${donePercent}%, which you claimed before` : 'Enter a percentage from 1 to 100' });
      return;
    }
    setBusy(true);
    try {
      const { claim: sent } = await api('/api/v1/progress-claims', { method: 'POST', body: { ...form, jobId: job.id, kind: next.kind, total: claim.total } });
      toast('Claim sent');
      navigate(`/progress-claims/${sent.id}`, { replace: true });
    } catch (err) {
      setErrors(err.fields || {});
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      {next.kind === 'progress' && (
        <Field {...field('percentDone')} label="How much of the whole job is done? (%)" inputMode="decimal" autoComplete="off"
          hint={donePercent > 0 ? `You claimed ${donePercent}% before. Count from the start of the job.` : `Of ${money(summary.price)}`} />
      )}
      {ready && <ClaimSums claim={claim} />}
      {!ready && next.expenses?.length > 0 && <p className="muted small">{next.expenses.length === 1 ? '1 expense goes' : `${next.expenses.length} expenses go`} on this claim too.</p>}
      <Field {...field('dueOn')} label="Pay by" type="date" />
      <Field {...field('paymentDetails')} label="How to pay you" as="textarea" rows={3} maxLength={500} hint="Account name, BSB and account number" />
      <Field {...field('note')} label="Note" optional as="textarea" rows={2} maxLength={1000} placeholder="For example The bedrooms are finished" />
      <button className="btn btn--primary btn--block" type="submit" disabled={busy}>{busy ? 'Sending…' : `Send claim${ready ? ` of ${money(claim.total)}` : ''}`}</button>
    </form>
  );
}

export default function NewProgressClaimPage() {
  const { id } = useParams();
  const { data, error } = useLoad(() => Promise.all([api(`/api/v1/progress-claims/job/${id}`), api('/api/v1/progress-claims/defaults')]), [id]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const [claims, defaults] = data;
  return (
    <div className="screen narrow">
      <Link to={`/jobs-for-others/${id}`} className="back-link">‹ {claims.job.trade}, {claims.job.projectName}</Link>
      <h1>{claims.next?.kind === 'retention' ? 'Claim the retention' : 'New progress claim'}</h1>
      {!claims.next?.kind && <div className="card empty"><strong>{claims.next?.why ?? 'You cannot send a claim for this job.'}</strong></div>}
      {claims.next?.kind && !defaults.hasAbn && <div className="info-box"><p>A claim needs your ABN. The owner adds it in <Link to="/profile?tab=business">My profile, Business</Link>.</p></div>}
      {claims.next?.kind && defaults.hasAbn && <ClaimForm data={claims} defaults={defaults} />}
    </div>
  );
}
