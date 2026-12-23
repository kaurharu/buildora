// One service or paper (G3): mark it as done, its files and its history
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import { dayBox } from '../time/hours.js';
import CheckForm from './CheckForm.jsx';
import { dueText, stateChip, stateLabel } from './checkText.js';

function DoneForm({ check, onSave, onCancel }) {
  const [form, setForm] = useState({ doneOn: dayBox(new Date()), nextDue: check.suggestedNext ?? '', note: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  async function submit(e) {
    e.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      await onSave(form);
    } catch (err) {
      setErrors(err.fields || { note: err.message });
      setBusy(false);
    }
  }
  const paper = check.kind === 'paper';
  return (
    <form onSubmit={submit} noValidate>
      <Field {...field('doneOn')} label={paper ? 'Renewed on' : 'Done on'} type="date" />
      <Field {...field('nextDue')} label={paper ? 'New last valid day' : 'Next one is due on'} type="date" />
      <Field {...field('note')} label="Note" optional as="textarea" rows={2} maxLength={500} />
      <div className="row">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>Save</button>
      </div>
    </form>
  );
}

export default function CheckPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/asset-checks/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [open, setOpen] = useState(null); // 'done' or 'edit'
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><Link to="/assets/checks" className="back-link">‹ Services and papers</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const k = data.check;
  const close = () => setOpen(null);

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
  const save = (path, method, text) => async (body) => { setData(await api(`${url}${path}`, { method, body })); close(); toast(text); };

  return (
    <div className="screen narrow">
      <Link to={`/assets/${k.assetId}`} className="back-link">‹ {k.assetNumber} {k.assetName}</Link>
      <div className="screen__head"><h1>{k.title}</h1><span className={`status-chip status-chip--${stateChip[k.state]}`}>{stateLabel(k)}</span></div>
      <ErrorBox title={message} />
      <section className="card">
        <p>{dueText(k)}{k.repeatMonths && <span className="muted"> · every {k.repeatMonths === 1 ? 'month' : `${k.repeatMonths} months`}</span>}</p>
        {k.kind === 'paper' && k.state === 'late' && <p className="field__error">This machine can&apos;t be checked out until you renew it.</p>}
        {open === 'done' && <DoneForm check={k} onCancel={close} onSave={save('/done', 'POST', 'Saved')} />}
        {open === 'edit' && <CheckForm check={k} submitLabel="Save changes" onCancel={close} onSave={save('', 'PUT', 'Saved')} />}
        {!open && (
          <>
            <button type="button" className="btn btn--primary btn--block" onClick={() => setOpen('done')}>{k.kind === 'paper' ? 'It is renewed' : 'It is done'}</button>
            <button type="button" className="btn btn--link btn--block" onClick={() => setOpen('edit')}>Change</button>
          </>
        )}
      </section>
      <section className="card">
        <h2 className="card__title">Files</h2>
        <ReceiptGrid receipts={k.files} url={url} folder="files" noun="file" canChange busy={busy} run={run} onChange={setData} empty="Add a photo or PDF of the paper or the service report." />
      </section>
      {k.log.length > 0 && (
        <section className="card">
          <h2 className="card__title">History</h2>
          <ul className="sample-list">
            {k.log.map((l) => (
              <li key={l.id} className="sample-list__row"><div><strong>{formatDay(l.doneOn)}</strong><span className="muted small">{l.doneBy} · was due {formatDay(l.dueOn)}</span>{l.note && <span className="pre-line">{l.note}</span>}</div></li>
            ))}
          </ul>
        </section>
      )}
      <button type="button" className="btn btn--danger btn--block" disabled={busy} onClick={() => run(async () => { await api(url, { method: 'DELETE' }); toast('Removed'); navigate(`/assets/${k.assetId}`, { replace: true }); })}>Remove from the list</button>
    </div>
  );
}
