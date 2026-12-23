// One defect (H7): the problem, the repair with photos, and the check. Both businesses use this screen.
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import { dayBox, timeText } from '../time/hours.js';
import { EVENTS, stateOf } from './defectText.js';

// The three answers, each with a note: fixed, closed, or not fixed yet
const ASK = {
  fixed: { title: 'What did you do?', label: 'Note', button: 'Mark as fixed', done: 'Marked as fixed' },
  close: { title: 'Close this defect?', label: 'Note', button: 'Yes, close it', done: 'Defect closed' },
  reopen: { title: 'What is still wrong?', label: 'Tell them what to do', button: 'Send back', done: 'Defect is open again', required: true },
};

function NoteForm({ ask, busy, onSend, onCancel }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const submit = (e) => {
    e.preventDefault();
    if (ask.required && note.trim().length < 3) setError('Write what is still wrong');
    else onSend(note);
  };
  return (
    <form className="card confirm" onSubmit={submit} noValidate>
      <strong>{ask.title}</strong>
      <Field id="note" label={ask.label} optional={!ask.required} as="textarea" rows={3} maxLength={500} value={note} error={error} onChange={(e) => setNote(e.target.value)} />
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Go back</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{ask.button}</button>
      </div>
    </form>
  );
}

export default function DefectPage() {
  const { id } = useParams();
  const toast = useToast();
  const url = `/api/v1/defects/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null); // a key of ASK
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const d = data.defect;
  const [chip, label] = stateOf(d);
  const isOpen = d.status === 'open';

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
  const send = (note) => run(async () => {
    setData(await api(`${url}/${asking}`, { method: 'POST', body: { note } }));
    toast(ASK[asking].done);
    setAsking(null);
  });
  const grid = { url, busy, run, onChange: setData, noun: 'photo' };

  return (
    <div className="screen narrow">
      <Link to={d.isMain ? `/projects/${d.projectId}?tab=defects` : `/jobs-for-others/${d.jobId}`} className="back-link">‹ {d.isMain ? d.projectName : `${d.trade}, ${d.projectName}`}</Link>
      <div className="screen__head"><h1>{d.title}</h1><span className={`status-chip status-chip--${chip}`}>{label}</span></div>
      <ErrorBox title={message} />
      {d.isMain && d.status === 'fixed' && <div className="info-box">{d.subName ?? 'Your own team'} says this is fixed. Look at the repair, then close it or send it back.</div>}
      {!d.isMain && d.status === 'fixed' && <div className="info-box">{d.mainName} checks your repair now.</div>}
      <section className="card">
        <dl className="details">
          <dt>Project</dt><dd>{d.projectName}{!d.isMain && d.address && <><br />{d.address}</>}</dd>
          {d.place && <><dt>Where</dt><dd>{d.place}</dd></>}
          {d.isMain && <><dt>Who fixes it</dt><dd>{d.subName ? `${d.subName}, ${d.trade}` : 'Own team'}</dd></>}
          {d.dueOn && <><dt>Fix by</dt><dd>{formatDay(d.dueOn)}</dd></>}
        </dl>
        {d.details && <p className="pre-line">{d.details}</p>}
      </section>
      <section className="card">
        <h2 className="card__title">The problem</h2>
        <ReceiptGrid {...grid} receipts={d.photos} folder="photos" canChange={d.canCheck && isOpen} empty="No photo yet. A photo helps to find the problem." />
      </section>
      {(d.canFix || d.fixPhotos.length > 0) && (
        <section className="card">
          <h2 className="card__title">The repair</h2>
          <ReceiptGrid {...grid} receipts={d.fixPhotos} folder="fix-photos" canChange={d.canFix} empty="Add a photo when it is fixed." />
        </section>
      )}
      {asking && <NoteForm ask={ASK[asking]} busy={busy} onSend={send} onCancel={() => setAsking(null)} />}
      {!asking && (
        <>
          {d.canFix && <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('fixed')}>Mark as fixed</button>}
          {d.canCheck && d.status === 'fixed' && <button type="button" className="btn btn--primary btn--block" onClick={() => setAsking('close')}>It is good, close it</button>}
          {d.canCheck && d.status !== 'open' && <button type="button" className="btn btn--secondary btn--block" onClick={() => setAsking('reopen')}>{d.status === 'fixed' ? 'Not fixed yet' : 'The problem is back'}</button>}
          {d.canCheck && isOpen && <Link className="btn btn--secondary btn--block" to={`/defects/${id}/edit`}>Change details</Link>}
          {d.canCheck && isOpen && <button type="button" className="btn btn--link btn--block" onClick={() => setAsking('close')}>Close without a repair</button>}
        </>
      )}
      <section className="card">
        <h2 className="card__title">What happened</h2>
        <ol className="payment-story">
          {d.events.map((e) => (
            <li key={e.id}>
              <strong>{EVENTS[e.kind]}{e.kind === 'assigned' && ` ${e.note}`}</strong>
              <span className="muted small"> {formatDay(dayBox(new Date(e.at)))}, {timeText(e.at)}, {e.by}</span>
              {e.note && e.kind !== 'assigned' && <div className="small">{e.note}</div>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
