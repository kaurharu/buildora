// One SWMS (I1): the office publishes it and sees who signed; workers read and sign; a main contractor only reads
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import RevisionText from './RevisionText.jsx';
import { chipOf, momentText } from './swmsText.js';

export default function SwmsPage() {
  const { id } = useParams();
  const { data, error, setData } = useLoad(() => api(`/api/v1/swms/${id}`), [id]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><Link to="/swms" className="back-link">‹ SWMS</Link><p className="field__error">{error.message}</p></div>;
  if (!data?.swms) return <div className="screen"><p className="muted">Loading…</p></div>;
  const s = data.swms;
  const shown = s.current ?? s.draft;
  const [chip, label] = s.status === 'archived' ? ['archived', 'Archived'] : chipOf(s.current?.state);

  async function run(action) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  const props = { s, busy, run, setData, url: `/api/v1/swms/${id}` };

  return (
    <div className="screen narrow">
      {s.access !== 'shared' && <Link to="/swms" className="back-link">‹ {s.access === 'office' ? 'SWMS library' : 'SWMS'}</Link>}
      <div className="screen__head"><h1>{shown.title}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <p className="muted">{[s.businessName, s.trade, s.current && `Revision ${s.current.number}`, s.current && `review by ${formatDay(s.current.reviewOn)}`].filter(Boolean).join(' · ')}</p>
      <ErrorBox title={message} />
      {s.access === 'office' && s.status === 'active' && s.draft && <Draft key={s.draft.id} {...props} />}
      {s.current && <RevisionText revision={s.current} />}
      {s.access === 'worker' && <Sign {...props} />}
      {s.access === 'office' && <Office key={`${s.status}-${s.current?.id}`} {...props} />}
    </div>
  );
}

function Draft({ s, busy, run, setData, url }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const d = s.draft;
  const publish = () => run(async () => { setData(await api(`${url}/publish`, { method: 'POST', body: { revisionId: d.id } })); toast(`Revision ${d.number} is published`); });
  const discard = () => run(async () => {
    const res = await api(`${url}/draft`, { method: 'DELETE' });
    toast('Draft deleted');
    if (res.swms) setData(res);
    else navigate('/swms', { replace: true });
  });
  return (
    <section className="card">
      <h2 className="card__title">Draft of revision {d.number}</h2>
      <p className="muted">{d.steps.length} {d.steps.length === 1 ? 'step' : 'steps'}. Nobody outside your office can see it.{d.changeNote && ` What is new: ${d.changeNote}`}</p>
      <ReceiptGrid receipts={d.files} url={`/api/v1/swms/revisions/${d.id}`} folder="files" noun="file" canChange busy={busy} run={run} onChange={setData} empty="You can add a file, for example a PDF or a drawing." />
      <Link className="btn btn--secondary btn--block" to={`/swms/${s.id}/edit`}>Change the draft</Link>
      {!asking && <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('publish')}>Publish revision {d.number}</button>}
      {!asking && <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setAsking('discard')}>Delete this draft</button>}
      {asking && (
        <div className="confirm">
          <p>{asking === 'discard' ? 'Delete this draft and its files? This cannot be undone.' : `After publishing, this text can't change any more.${d.number > 1 ? ' Everyone has to sign again.' : ''}`}</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Go back</button>
            {asking === 'publish'
              ? <button type="button" className="btn btn--primary" disabled={busy} onClick={publish}>Yes, publish</button>
              : <button type="button" className="btn btn--danger" disabled={busy} onClick={discard}>Yes, delete</button>}
          </div>
        </div>
      )}
    </section>
  );
}

function Sign({ s, busy, run, setData, url }) {
  const toast = useToast();
  const [read, setRead] = useState(false);
  if (s.signedAt) return <div className="info-box">You signed this on {momentText(s.signedAt)}.</div>;
  const sign = () => run(async () => { setData(await api(`${url}/sign`, { method: 'POST', body: { revisionId: s.current.id } })); toast('Signed. Work safely.'); });
  return (
    <section className="card">
      <label className="check"><input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} /> I read this, I understand it, and I will work this way.</label>
      <button type="button" className="btn btn--primary btn--block" disabled={!read || busy} onClick={sign}>Sign</button>
    </section>
  );
}

function Office({ s, busy, run, setData, url }) {
  const toast = useToast();
  const [used, setUsed] = useState(() => s.projects.filter((p) => p.used).map((p) => p.id));
  const active = s.status === 'active';
  const signed = s.people.filter((p) => p.signedAt).length;
  const saveProjects = () => run(async () => { setData(await api(`${url}/projects`, { method: 'PUT', body: { projectIds: used } })); toast('Projects saved'); });
  const setStatus = (step, done) => run(async () => { setData(await api(`${url}/${step}`, { method: 'POST' })); toast(done); });
  return (
    <>
      {active && s.current && !s.draft && <Link className="btn btn--secondary btn--block" to={`/swms/${s.id}/edit`}>Make a new revision</Link>}
      {active && (
        <section className="card">
          <h2 className="card__title">Used on</h2>
          <p className="muted small">The workers and supervisors of these projects have to sign it.</p>
          {s.projects.length === 0 && <p className="muted">You have no open projects.</p>}
          {s.projects.map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={used.includes(p.id)} onChange={(e) => setUsed(e.target.checked ? [...used, p.id] : used.filter((x) => x !== p.id))} /> {p.name}
            </label>
          ))}
          {s.projects.length > 0 && <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={saveProjects}>Save projects</button>}
        </section>
      )}
      {active && s.current && (
        <section className="card">
          <h2 className="card__title">Signed: {signed} of {s.people.length}</h2>
          {s.people.length === 0 && <p className="muted">Nobody has to sign yet. Choose a project with workers above.</p>}
          <ul className="sample-list">
            {s.people.map((p) => (
              <li key={p.id} className="sample-list__row"><span>{p.name}</span>{p.signedAt ? <span className="muted small">{momentText(p.signedAt)}</span> : <span className="status-chip status-chip--pending">Not yet</span>}</li>
            ))}
          </ul>
        </section>
      )}
      {s.revisions.length > 0 && (
        <section className="card">
          <h2 className="card__title">Revisions</h2>
          <ul className="sample-list">
            {s.revisions.map((r) => (
              <li key={r.id} className="sample-list__row">
                <div><Link to={`/swms/revisions/${r.id}`}>Revision {r.number}</Link><span className="muted small">{momentText(r.publishedAt)}, {r.publishedBy}</span>{r.changeNote && <span className="small">{r.changeNote}</span>}</div>
                <span className={`status-chip status-chip--${r.status === 'current' ? 'active' : 'archived'}`}>{r.status === 'current' ? 'In use' : 'Old'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {active
        ? s.current && <button type="button" className="btn btn--link btn--block" disabled={busy} onClick={() => setStatus('archive', 'Archived')}>Archive</button>
        : <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => setStatus('restore', 'Back in use')}>Restore</button>}
    </>
  );
}
