// The induction of one project (I4): the team reads and signs it, the office and the supervisor see who did
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDay } from '../projects/labels.js';
import { stateChip } from './inductionText.js';
import SignaturePad from './SignaturePad.jsx';
import { momentText } from './swmsText.js';

function SignForm({ url, induction, onSaved }) {
  const toast = useToast();
  const [ticked, setTicked] = useState([]);
  const [signature, setSignature] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const total = induction.points.length + 1; // the emergency plan is the last one

  async function save(e) {
    e.preventDefault();
    if (ticked.length < total) { setMessage('Read and tick every point first.'); return; }
    if (!signature) { setMessage('Sign in the box.'); return; }
    setBusy(true);
    setMessage(null);
    try {
      onSaved(await api(`${url}/sign`, { method: 'POST', body: { version: induction.version, signature } }));
      toast('Done. Work safely.');
    } catch (err) {
      setMessage(err.message);
      setBusy(false);
    }
  }
  const box = (i, text) => (
    <label key={i} className="check">
      <input type="checkbox" checked={ticked.includes(i)} onChange={(e) => setTicked(e.target.checked ? [...ticked, i] : ticked.filter((x) => x !== i))} /> <span className="pre-line">{text}</span>
    </label>
  );
  return (
    <form onSubmit={save} noValidate>
      <section className="card">
        <h2 className="card__title">Rules of this site</h2>
        <p className="muted small">Tick each one after you read it.</p>
        {induction.points.map((text, i) => box(i, text))}
      </section>
      <section className="card">
        <h2 className="card__title">In an emergency</h2>
        {box(induction.points.length, induction.emergency)}
      </section>
      <section className="card">
        <SignaturePad value={signature} onChange={setSignature} />
        <ErrorBox title={message} />
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{busy ? 'Saving…' : 'I understand, sign'}</button>
        <p className="muted small">It is valid for {induction.validMonths} months.</p>
      </section>
    </form>
  );
}

export function InductionText({ points, emergency }) {
  return (
    <>
      <section className="card"><h2 className="card__title">Rules of this site</h2><ol className="rule-list">{points.map((text, i) => <li key={i}>{text}</li>)}</ol></section>
      <section className="card"><h2 className="card__title">In an emergency</h2><p className="pre-line">{emergency}</p></section>
    </>
  );
}

export default function InductionPage() {
  const { projectId } = useParams();
  const url = `/api/v1/inductions/${projectId}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  if (error) return <div className="screen"><Link to="/inductions" className="back-link">‹ Site inductions</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { induction, mine, people, records } = data;
  const [colour, label] = mine ? stateChip(mine.state) : [];
  return (
    <div className="screen narrow">
      <Link to="/inductions" className="back-link">‹ Site inductions</Link>
      <div className="screen__head"><h1>{data.projectName}</h1>{mine && <span className={`status-chip status-chip--${colour}`}>{label}</span>}</div>
      {mine?.expiresOn && <div className="info-box">{mine.state === 'expired' ? `Your induction ended on ${formatDay(mine.expiresOn)}. Do it again before you go on.` : `Your induction is valid until ${formatDay(mine.expiresOn)}.${mine.state === 'expiring' ? ' You can do it again now.' : ''}`}</div>}
      {!induction && <div className="card empty"><p className="muted">This site has no induction yet.{data.canEdit && ' Write down what everyone has to know before they start.'}</p></div>}
      {data.canEdit && !induction && <Link className="btn btn--primary btn--block" to={`/inductions/${projectId}/edit`}>Write the induction</Link>}
      {induction && (data.canSign
        ? <SignForm key={induction.version} url={url} induction={induction} onSaved={setData} />
        : <InductionText points={induction.points} emergency={induction.emergency} />)}
      {induction && data.canEdit && <Link className="btn btn--secondary btn--block" to={`/inductions/${projectId}/edit`}>Change the induction</Link>}
      {induction && people && (
        <section className="card">
          <h2 className="card__title">Team</h2>
          {people.length === 0 && <p className="muted">Nobody is in the team of this project yet.</p>}
          <ul className="sample-list">
            {people.map((p) => {
              const [c, text] = stateChip(p.state);
              return <li key={p.id} className="sample-list__row"><div><strong>{p.name}</strong>{p.expiresOn && <span className="muted small">until {formatDay(p.expiresOn)}</span>}</div><span className={`status-chip status-chip--${c}`}>{text}</span></li>;
            })}
          </ul>
        </section>
      )}
      {records.length > 0 && (
        <section className="card">
          <h2 className="card__title">{people ? 'Signed inductions' : 'My signed inductions'}</h2>
          <ul className="sample-list">
            {records.map((r) => <li key={r.id} className="sample-list__row"><Link to={`/inductions/records/${r.id}`}>{r.name}</Link><span className="muted small">{momentText(r.signedAt)}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
