// One day in the site diary, with its photos (1.24)
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import { momentText } from '../whs/swmsText.js';
import { crewText, WEATHER } from './diaryText.js';

export default function DiaryEntryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/diary/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const back = <Link to="/diary" className="back-link">‹ Site diary</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const d = data.entry;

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
  const remove = () => run(async () => { await api(url, { method: 'DELETE' }); toast('Entry deleted'); navigate('/diary', { replace: true }); });

  return (
    <div className="screen narrow">
      {back}
      <h1>{formatDay(d.day)}</h1>
      <section className="card">
        <dl className="details">
          <dt>Project</dt><dd><Link to={`/projects/${d.projectId}`}>{d.projectName}</Link></dd>
          {d.weather && <><dt>Weather</dt><dd>{WEATHER[d.weather]}</dd></>}
          {d.hoursLost > 0 && <><dt>Hours lost</dt><dd>{d.hoursLost}</dd></>}
          {d.crew > 0 && <><dt>Crew</dt><dd>{crewText(d.crew)}</dd></>}
          <dt>Written</dt><dd>{d.writtenBy}, {momentText(d.createdAt)}</dd>
        </dl>
        <p className="pre-line">{d.notes}</p>
        {d.canChange && <Link to={`/diary/${id}/edit`}>Change</Link>}
      </section>
      <section className="card">
        <h2 className="card__title">Photos</h2>
        <ReceiptGrid receipts={d.photos} url={url} folder="photos" noun="photo" canChange={d.canChange} busy={busy} run={run} onChange={setData} empty="Add up to 5 photos." />
      </section>
      <ErrorBox title={message} />
      <p className="muted small">{d.canChange ? 'You can change this entry until the end of the day after you wrote it. Then it is fixed.' : 'This entry is fixed.'}</p>
      {d.canChange && !asking && <button type="button" className="btn btn--link btn--block danger-link" onClick={() => setAsking(true)}>Delete this entry</button>}
      {asking && (
        <div className="card confirm">
          <p>Delete this entry with its photos? This cannot be undone.</p>
          <div className="row">
            <button type="button" className="btn btn--link" onClick={() => setAsking(false)}>Go back</button>
            <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
          </div>
        </div>
      )}
    </div>
  );
}
