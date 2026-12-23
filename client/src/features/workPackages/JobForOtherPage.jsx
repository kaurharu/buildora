// One job from another contractor: read the terms, accept or decline, then start and finish (CR-06)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import ProgressClaims from '../progressClaims/ProgressClaims.jsx';
import JobExpenses from '../jobExpenses/JobExpenses.jsx';
import JobDefects from '../defects/JobDefects.jsx';
import JobRatings from '../ratings/JobRatings.jsx';
import AskReason from './AskReason.jsx';
import PackageChip from './PackageChip.jsx';
import { datesText, retentionText } from './packageText.js';

const groupOf = (status) => ({ sent: 'new', accepted: 'active', working: 'active' }[status] || 'finished');

export default function JobForOtherPage() {
  const { id } = useParams();
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api(`/api/v1/jobs-for-others/${id}`), [id]);
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);

  if (error) return <div className="screen"><Link to="/jobs-for-others" className="back-link">‹ Jobs for other contractors</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { job } = data;

  async function step(name, done, body) {
    setBusy(true);
    try {
      setData(await api(`/api/v1/jobs-for-others/${id}/${name}`, { method: 'POST', ...(body && { body }) }));
      setDeclining(false);
      toast(done);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  const rows = [
    ['Contractor', job.contractor.businessName],
    ['Contact', job.contractor.contactName && <>{job.contractor.contactName}<br /><a href={`mailto:${job.contractor.contactEmail}`}>{job.contractor.contactEmail}</a></>],
    ['Project', job.project.name],
    ['Address', job.project.address],
    ['Stage', job.stage],
    ['Dates', datesText(job)],
    ['Agreed price', `${money(job.agreedPrice)} without GST`],
    ['Retention', retentionText(job.agreedPrice, job.retentionPct)],
  ].filter(([, value]) => value);

  return (
    <div className="screen narrow">
      <Link to={`/jobs-for-others?show=${groupOf(job.status)}`} className="back-link">‹ Jobs for other contractors</Link>
      <div className="screen__head">
        <h1>{job.trade}</h1>
        <PackageChip received status={job.status} />
      </div>
      {job.reason && <div className="info-box"><p>Reason: {job.reason}</p></div>}
      <div className="card"><dl className="details">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>
      <div className="card">
        <h2 className="card__title">Scope of work</h2>
        <p className="pre-line">{job.scope}</p>
      </div>
      {job.acceptedAt && job.status !== 'accepted' && <ProgressClaims key={`claims-${job.status}`} jobId={job.id} />}
      {job.acceptedAt && <JobDefects jobId={job.id} />}
      {job.acceptedAt && <JobExpenses jobId={job.id} />}
      {job.acceptedAt && <JobRatings key={`ratings-${job.status}`} jobId={job.id} />}
      {job.retentionPct > 0 && job.status === 'sent' && <p className="muted small">Retention is the part {job.contractor.businessName} keeps back until the work is proven good.</p>}

      {!job.project.closed && job.documentsOk === false && (
        <div className="info-box"><p>{job.contractor.businessName} needs your insurance and licences first. <Link to={`/document-requests/${job.contractor.id}`}>See what is needed</Link></p></div>
      )}
      {!job.project.closed && job.status === 'sent' && !declining && (
        <div className="row">
          <button type="button" className="btn btn--secondary" onClick={() => setDeclining(true)}>Decline</button>
          <button type="button" className="btn btn--primary" disabled={busy || job.documentsOk === false} onClick={() => step('accept', 'Job accepted', { sentAt: job.sentAt })}>Accept job</button>
        </div>
      )}
      {job.status === 'sent' && declining && (
        <AskReason title="Decline this job?" text={`${job.contractor.businessName} is told, and can change the job and send it again.`} submitLabel="Yes, decline"
          hint={`${job.contractor.businessName} can read this`} busy={busy} onCancel={() => setDeclining(false)} onSend={(reason) => step('decline', 'Job declined', { reason })} />
      )}
      {!job.project.closed && job.status === 'accepted' && <button type="button" className="btn btn--primary btn--block" disabled={busy || job.documentsOk === false} onClick={() => step('start', 'Work started')}>Start work</button>}
      {!job.project.closed && job.status === 'working' && <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => step('complete', 'Marked as complete')}>Mark as complete</button>}
    </div>
  );
}
