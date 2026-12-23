// One pay run (F6): check everyone's pay while it is a draft, then finalise it
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import ExtraForm from './ExtraForm.jsx';
import PayslipCard from './PayslipCard.jsx';
import SuperCard from './SuperCard.jsx';

const people = (n) => (n === 1 ? '1 person' : `${n} people`);

// Things to look at before finalising. None of them stops the run.
function Checks({ run }) {
  return (
    <>
      {run.oldTable && <ErrorBox title="The tax table is from an earlier year">The payday is in a new financial year, but the newest table in Buildora starts on {formatDay(run.taxTableFrom)}. Add the new ATO table before you finalise.</ErrorBox>}
      {run.notReady?.map((p) => (
        <div key={p.id} className="info-box"><span><strong>{p.fullName}</strong> is left out: no {p.missing.join(' and no ')}. <Link to={`/employees/${p.id}`}>Fill it in</Link></span></div>
      ))}
      {run.payslips.filter((s) => !s.superFund && Number(s.superAmount) > 0).map((s) => (
        <div key={s.userId} className="info-box"><span>A payslip has to name the super fund, and <strong>{s.fullName}</strong> has none yet. <Link to={`/employees/${s.userId}`}>Fill it in</Link></span></div>
      ))}
      {run.unapprovedPeople > 0 && <div className="info-box"><span>{people(run.unapprovedPeople)} still {run.unapprovedPeople === 1 ? 'has' : 'have'} hours in this period that are not approved. <Link to={`/timesheets?week=${run.firstDay}`}>Open Timesheets</Link></span></div>}
      {run.olderPeople > 0 && <div className="info-box"><span>{people(run.olderPeople)} {run.olderPeople === 1 ? 'has' : 'have'} unpaid hours in the four weeks before this. Make a pay run for those weeks too.</span></div>}
    </>
  );
}

export default function PayRunPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/pay-runs/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [open, setOpen] = useState(null); // 'extra', 'finalise', 'reopen' or 'delete'
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = <Link to="/payroll" className="back-link">‹ Payroll</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const run = data.payRun;
  const { totals } = run;
  const draft = run.status === 'draft';
  const show = (name) => { setOpen(name); setErrors({}); setMessage(null); setReason(''); };

  async function send(path, options, done) {
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      setData(await api(`${url}${path}`, options));
      setOpen(null);
      if (done) toast(done);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      if (err.code === 'PAY_CHANGED') {
        setOpen(null);
        setData(await api(url));
      }
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    setMessage(null);
    try {
      await downloadFile(`${url}/csv`, `${run.number}.csv`);
    } catch (err) {
      setMessage(err.message);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await api(url, { method: 'DELETE' });
      toast('Draft deleted');
      navigate('/payroll');
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      {back}
      <div className="screen__head"><h1>{run.number}</h1><span className={`status-chip status-chip--${draft ? 'pending' : 'active'}`}>{draft ? 'Draft' : 'Finalised'}</span></div>
      <p className="muted">{formatDay(run.firstDay)} to {formatDay(run.lastDay)} · payday {formatDay(run.payOn)}</p>
      <ErrorBox title={message} />
      <Checks run={run} />
      <section className="card">
        <h2 className="card__title">{draft ? 'What it comes to' : 'What to pay'}</h2>
        <dl className="details order-sums">
          <dt>Before tax</dt><dd>{money(totals.gross)}</dd>
          <dt>Tax, to the ATO</dt><dd>{money(totals.tax)}</dd>
          {Number(totals.reimbursed) > 0 && <><dt>Claims paid back</dt><dd>{money(totals.reimbursed)}</dd></>}
          <dt>To {people(run.payslips.length)}</dt><dd>{money(totals.net)}</dd>
          <dt>Super {run.superRate}%, to the funds</dt><dd>{money(totals.superAmount)}</dd>
        </dl>
        {!draft && <p className="muted small">Finalised by {run.finalisedBy}. Pay from your bank. Buildora does not move money or report to the ATO.</p>}
        {draft && run.claimCount > 0 && (
          <label className="check">
            <input type="checkbox" checked={run.includeClaims} disabled={busy} onChange={(e) => send('/claims', { method: 'PUT', body: { includeClaims: e.target.checked } })} />
            Also pay back {run.claimCount} approved expense {run.claimCount === 1 ? 'claim' : 'claims'}
          </label>
        )}
      </section>

      {!draft && Number(totals.superAmount) > 0 && <SuperCard run={run} busy={busy} error={errors.paidOn} onSave={(paidOn) => send('/super', { method: 'PUT', body: { paidOn } }, 'Saved')} />}

      {run.payslips.length === 0 && <div className="card empty"><strong>Nobody to pay yet</strong><p className="muted">Approved hours and approved paid leave of these days appear here.</p></div>}
      {run.payslips.map((s) => (
        <PayslipCard key={s.userId} slip={s} superRate={run.superRate} busy={busy} onRemoveExtra={draft ? (extraId) => send(`/extras/${extraId}`, { method: 'DELETE' }, 'Removed') : null} />
      ))}

      {draft && !open && (
        <>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => show('extra')}>+ Add an extra</button>
          {run.payslips.length > 0 && <button type="button" className="btn btn--primary btn--block" onClick={() => show('finalise')}>Finalise {money(totals.net)}</button>}
          <button type="button" className="btn btn--danger btn--block" onClick={() => show('delete')}>Delete this draft</button>
        </>
      )}
      {!draft && !open && (
        <>
          <button type="button" className="btn btn--secondary btn--block" onClick={download}>Download for your accountant (CSV)</button>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => show('reopen')}>Reopen to fix a mistake</button>
        </>
      )}
      {open === 'extra' && <ExtraForm people={run.people} errors={errors} busy={busy} onCancel={() => show(null)} onSave={(body) => send('/extras', { method: 'POST', body }, 'Extra saved')} />}
      {open === 'finalise' && (
        <div className="card">
          <p>Finalise {run.number} for {people(run.payslips.length)}? The amounts are fixed, and each person can open their payslip.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => show(null)}>Go back</button>
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => send('/finalise', { method: 'POST', body: { gross: totals.gross, net: totals.net } }, 'Pay run finalised')}>Yes, finalise</button>
          </div>
        </div>
      )}
      {open === 'delete' && (
        <div className="card">
          <p>Delete this draft? The hours stay approved, and you can start a new pay run for them.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => show(null)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
          </div>
        </div>
      )}
      {open === 'reopen' && (
        <form className="card" noValidate onSubmit={(e) => { e.preventDefault(); send('/reopen', { method: 'POST', body: { reason } }, 'This is a draft again'); }}>
          <h2 className="card__title">Reopen {run.number}</h2>
          <p>Only do this if you have not paid anyone yet. For a mistake found later, add an extra in the next pay run.</p>
          <Field id="reason" label="Reason" autoComplete="off" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} error={errors.reason} hint="Kept in the activity log" />
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => show(null)}>Go back</button>
            <button type="submit" className="btn btn--danger" disabled={busy}>Yes, reopen</button>
          </div>
        </form>
      )}
    </div>
  );
}
