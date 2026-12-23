// One trade on a project: its terms, change them, send them to the subcontractor and follow the work (CR-06)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import CostCodePicker from '../../components/CostCodePicker.jsx';
import { money } from '../materials/money.js';
import ProgressClaims from '../progressClaims/ProgressClaims.jsx';
import JobExpenses from '../jobExpenses/JobExpenses.jsx';
import JobDefects from '../defects/JobDefects.jsx';
import JobRatings from '../ratings/JobRatings.jsx';
import AskReason from './AskReason.jsx';
import PackageChip from './PackageChip.jsx';
import PackageForm from './PackageForm.jsx';
import { datesText, retentionText } from './packageText.js';

function EditPackage({ workPackage: w, onSaved, onCancel }) {
  const { data, error } = useLoad(() => api(`/api/v1/projects/${w.project.id}`), [w.project.id]);
  if (error) return <p className="field__error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <PackageForm stages={data.stages} workPackage={w} submitLabel="Save changes"
        onSave={async (body) => onSaved(await api(`/api/v1/work-packages/${w.id}`, { method: 'PUT', body }))} />
      <button type="button" className="btn btn--link btn--block" onClick={onCancel}>Cancel</button>
    </>
  );
}

export default function PackagePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/work-packages/${id}`), [id]);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(null); // 'remove' or 'cancel'
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(null); // why the job cannot be sent (H1)

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const w = data.workPackage;
  const open = w.project.status !== 'closed';
  const editable = open && ['not_assigned', 'in_house', 'planned', 'declined'].includes(w.status);
  const sub = w.subcontractor?.businessName;
  const backTo = `/projects/${w.project.id}?tab=subcontractors`;

  async function remove() {
    try {
      await api(`/api/v1/work-packages/${id}`, { method: 'DELETE' });
      toast(`${w.trade.name} removed`);
      navigate(backTo, { replace: true });
    } catch (err) {
      toast(err.message);
    }
  }

  async function step(name, done, body) {
    setBusy(true);
    setBlocked(null);
    try {
      setData(await api(`/api/v1/work-packages/${id}/${name}`, { method: 'POST', ...(body && { body }) }));
      setAsking(null);
      toast(done);
    } catch (err) {
      if (err.code === 'DOCUMENTS_NEEDED') setBlocked(err.message);
      else toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = [
    ['Subcontractor', w.subcontractor && <Link to={`/subcontractors/${w.subcontractor.id}`}>{w.subcontractor.businessName}</Link>],
    ['Stage', w.stage?.name],
    ['Dates', datesText(w)],
    ['Agreed price', w.agreedPrice && `${money(w.agreedPrice)} without GST`],
    ['Retention', w.subcontractor && retentionText(w.agreedPrice, w.retentionPct)],
    ['Cost code', open ? <CostCodePicker path={`/api/v1/work-packages/${id}/cost-code`} costCodeId={w.costCode?.id} costCode={w.costCode?.name} onChange={setData} /> : w.costCode?.name],
  ].filter(([, value]) => value);

  return (
    <div className="screen narrow">
      <Link to={backTo} className="back-link">‹ {w.project.name}</Link>
      <div className="screen__head">
        <h1>{w.trade.name}</h1>
        <PackageChip status={w.status} />
      </div>
      {w.reason && !editing && <div className="info-box"><p>Reason: {w.reason}</p></div>}
      {editing ? (
        <EditPackage workPackage={w} onCancel={() => setEditing(false)} onSaved={(res) => { setData(res); setEditing(false); toast('Saved'); }} />
      ) : (
        <>
          {rows.length > 0 && <div className="card"><dl className="details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>}
          <div className="card">
            <h2 className="card__title">Scope of work</h2>
            <p className={w.scope ? 'pre-line' : 'muted'}>{w.scope || 'Nothing written yet.'}</p>
          </div>
          {w.acceptedAt && w.status !== 'declined' && <ProgressClaims key={`claims-${w.status}`} jobId={w.id} />}
          {w.acceptedAt && w.status !== 'declined' && <JobExpenses jobId={w.id} />}
          {w.acceptedAt && w.status !== 'declined' && <JobDefects jobId={w.id} />}
          {w.acceptedAt && w.status !== 'declined' && <JobRatings key={`ratings-${w.status}`} jobId={w.id} subName={sub} />}
          {open && ['planned', 'declined'].includes(w.status) && !asking && (
            <>
              <button type="button" className="btn btn--primary btn--block" disabled={busy || !w.scope || !w.agreedPrice} onClick={() => step('send', `Sent to ${sub}`)}>Send to {sub}</button>
              {(!w.scope || !w.agreedPrice) && <p className="muted small">Fill in the scope of work and the agreed price first.</p>}
            </>
          )}
          {blocked && <div className="info-box" role="alert"><p>{blocked} <Link to={`/subcontractors/${w.subcontractor.id}`}>Open {sub}</Link></p></div>}
          {editable && !asking && <button type="button" className="btn btn--secondary btn--block" onClick={() => setEditing(true)}>Edit</button>}
          {editable && !asking && <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setAsking('remove')}>Remove this trade</button>}
          {asking === 'remove' && (
            <div className="card confirm">
              <strong>Remove {w.trade.name} from {w.project.name}?</strong>
              <div className="row">
                <button type="button" className="btn btn--link" onClick={() => setAsking(null)}>Cancel</button>
                <button type="button" className="btn btn--danger" onClick={remove}>Yes, remove</button>
              </div>
            </div>
          )}
          {open && w.status === 'sent' && (
            <>
              <p className="muted small">Waiting for {sub} to answer. To change the job, take it back first.</p>
              <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => step('withdraw', 'Job taken back')}>Take back</button>
            </>
          )}
          {open && w.status === 'complete' && (
            <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => step('reopen', 'Job is open again')}>Not finished yet</button>
          )}
          {open && ['accepted', 'working'].includes(w.status) && !asking && (
            <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setAsking('cancel')}>Cancel this job</button>
          )}
          {asking === 'cancel' && (
            <AskReason title={`Cancel the job of ${sub}?`} text="The agreed price stops counting in your budget. This can't be undone." submitLabel="Yes, cancel job" required
              hint={`${sub} can read this`} busy={busy} onCancel={() => setAsking(null)} onSend={(reason) => step('cancel', 'Job cancelled', { reason })} />
          )}
        </>
      )}
    </div>
  );
}
