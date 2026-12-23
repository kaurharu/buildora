// One incident (I3): the report, photos, witnesses and the actions that stop it from happening again
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import { mayNeedRegulator, severityChip, severityLabel } from './incidentText.js';
import RegulatorNote from './RegulatorNote.jsx';
import { momentText } from './swmsText.js';

// A small form that opens inside a card. fields: [key, label, props]; send throws when something is wrong.
function PartForm({ start, fields, submitLabel, onSend, onCancel }) {
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      await onSend(form);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      {fields.map(([key, label, { options, ...props }]) => (options ? (
        <div key={key} className="field">
          <label htmlFor={key}>{label}</label>
          <select id={key} className="select select--block" value={form[key]} aria-invalid={errors[key] ? true : undefined} onChange={(e) => setForm({ ...form, [key]: e.target.value })}>
            <option value="">Choose a person</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          {errors[key] && <p className="field__error">{errors[key]}</p>}
        </div>
      ) : <Field key={key} id={key} label={label} value={form[key]} error={errors[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />))}
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn btn--primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

export default function IncidentPage() {
  const { id } = useParams();
  const toast = useToast();
  const url = `/api/v1/incidents/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(null); // 'witness', 'action' or 'regulator'
  if (error) return <div className="screen"><Link to="/incidents" className="back-link">‹ Incidents</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const i = data.incident;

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
  const send = async (path, method, body) => setData(await api(`${url}/${path}`, { method, ...(body && { body }) }));
  // For the small forms: an error goes back to the form, a success closes it
  const part = (path, method, done) => async (body) => { await send(path, method, body); setOpen(null); toast(done); };
  const close = () => setOpen(null);

  return (
    <div className="screen narrow">
      <Link to="/incidents" className="back-link">‹ Incidents</Link>
      <div className="screen__head"><h1>{i.title}</h1><span className={`status-chip status-chip--${severityChip(i.severity)}`}>{severityLabel(i.severity)}</span></div>
      {i.status === 'closed' && <div className="info-box">Closed on {momentText(i.closedAt)} by {i.closedBy}.</div>}
      {i.canChange && mayNeedRegulator(i.severity) && !i.regulatorToldOn && <RegulatorNote />}
      <section className="card">
        <dl className="details">
          <dt>Project</dt><dd>{i.projectName}</dd>
          <dt>When</dt><dd>{formatDay(i.happenedOn)}, {i.happenedAt}</dd>
          {i.place && <><dt>Where</dt><dd>{i.place}</dd></>}
          {i.injured && <><dt>Hurt</dt><dd>{i.injured}</dd></>}
          <dt>Reported by</dt><dd>{i.reportedBy}, {momentText(i.reportedAt)}</dd>
        </dl>
        <p className="pre-line">{i.description}</p>
        {i.firstResponse && <><strong className="small">Done right away</strong><p className="pre-line">{i.firstResponse}</p></>}
        {i.canChange && <Link to={`/incidents/${id}/edit`}>Change the report</Link>}
      </section>

      {(mayNeedRegulator(i.severity) || i.regulatorToldOn) && (
        <section className="card">
          <h2 className="card__title">WHS regulator</h2>
          {open !== 'regulator' && <p className={i.regulatorToldOn ? undefined : 'muted'}>{i.regulatorToldOn ? `Told on ${formatDay(i.regulatorToldOn)}${i.regulatorReference ? `, reference ${i.regulatorReference}` : ''}` : 'Not told yet, or not needed.'}</p>}
          {open === 'regulator'
            ? <PartForm start={{ toldOn: i.regulatorToldOn ?? '', reference: i.regulatorReference ?? '' }} submitLabel="Save" onCancel={close} onSend={part('regulator', 'PUT', 'Saved')}
                fields={[['toldOn', 'Told on', { type: 'date' }], ['reference', 'Reference number', { optional: true, maxLength: 60, autoComplete: 'off' }]]} />
            : i.canChange && <button type="button" className="btn btn--secondary btn--block" onClick={() => setOpen('regulator')}>{i.regulatorToldOn ? 'Change' : 'We told the regulator'}</button>}
        </section>
      )}

      <section className="card">
        <h2 className="card__title">Photos</h2>
        <ReceiptGrid receipts={i.photos} url={url} folder="photos" noun="photo" canChange={i.canChange} busy={busy} run={run} onChange={setData} empty="No photo yet." />
      </section>

      <section className="card">
        <h2 className="card__title">Witnesses</h2>
        {i.witnesses.length === 0 && <p className="muted">Nobody added yet.</p>}
        <ul className="sample-list">
          {i.witnesses.map((w) => (
            <li key={w.id} className="sample-list__row">
              <div><strong>{w.name}</strong>{w.contact && <span className="muted small">{w.contact}</span>}{w.statement && <span className="pre-line">{w.statement}</span>}</div>
              {i.canChange && <button type="button" className="link-button small" disabled={busy} aria-label={`Remove witness ${w.name}`} onClick={() => run(() => send(`witnesses/${w.id}`, 'DELETE'))}>Remove</button>}
            </li>
          ))}
        </ul>
        {open === 'witness'
          ? <PartForm start={{ name: '', contact: '', statement: '' }} submitLabel="Add witness" onCancel={close} onSend={part('witnesses', 'POST', 'Witness added')}
              fields={[['name', 'Full name', { maxLength: 120, autoComplete: 'off' }], ['contact', 'Phone or email', { optional: true, maxLength: 120, autoComplete: 'off' }], ['statement', 'What did they see?', { optional: true, as: 'textarea', rows: 3, maxLength: 2000 }]]} />
          : i.canChange && <button type="button" className="btn btn--secondary btn--block" onClick={() => setOpen('witness')}>+ Add a witness</button>}
      </section>

      <section className="card">
        <h2 className="card__title">Actions</h2>
        <p className="muted small">What do we do so this doesn&apos;t happen again?</p>
        <ul className="sample-list">
          {i.actions.map((a) => (
            <li key={a.id} className="sample-list__row">
              <div><strong>{a.task}</strong><span className="muted small">{a.assignedTo} · by {formatDay(a.dueOn)}</span>{a.doneAt && <span className="muted small">Done {momentText(a.doneAt)}, {a.doneBy}</span>}
                {i.canChange && <button type="button" className="link-button small" disabled={busy} aria-label={`${a.doneAt ? 'Not done' : 'Mark as done'}: ${a.task}`} onClick={() => run(() => send(`actions/${a.id}`, 'PUT', { done: !a.doneAt }))}>{a.doneAt ? 'Not done after all' : 'Mark as done'}</button>}
              </div>
              <span className={`status-chip status-chip--${a.doneAt ? 'active' : a.overdue ? 'expired' : 'pending'}`}>{a.doneAt ? 'Done' : a.overdue ? 'Overdue' : 'To do'}</span>
            </li>
          ))}
        </ul>
        {open === 'action'
          ? <PartForm start={{ task: '', assignedTo: '', dueOn: '' }} submitLabel="Add action" onCancel={close} onSend={part('actions', 'POST', 'Action added')}
              fields={[['task', 'What has to be done?', { maxLength: 300, autoComplete: 'off' }], ['assignedTo', 'Who does it?', { options: i.people }], ['dueOn', 'By when?', { type: 'date' }]]} />
          : i.canChange && <button type="button" className="btn btn--secondary btn--block" onClick={() => setOpen('action')}>+ Add an action</button>}
      </section>

      <ErrorBox title={message} />
      {i.canClose && i.canChange && <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => run(async () => { await send('close', 'POST'); toast('Incident closed'); })}>Close this incident</button>}
      {i.canClose && !i.canChange && <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => run(async () => { await send('reopen', 'POST'); toast('Open again'); })}>Open it again</button>}
    </div>
  );
}
