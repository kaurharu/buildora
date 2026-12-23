// One check-out (G2): photos and condition when a machine leaves, and again when it comes back
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';
import { formatDay } from '../projects/labels.js';
import { momentText } from '../whs/swmsText.js';
import { CONDITIONS } from './labels.js';

function ConditionForm({ label, busy, onSend }) {
  const [form, setForm] = useState({ condition: '', note: '' });
  const [errors, setErrors] = useState({});
  async function submit(e) {
    e.preventDefault();
    setErrors({});
    await onSend(form, setErrors);
  }
  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="condition">Condition</label>
        <select id="condition" className="select select--block" value={form.condition} aria-invalid={errors.condition ? true : undefined} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
          <option value="">Choose…</option>
          {Object.entries(CONDITIONS).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        {errors.condition && <p className="field__error">{errors.condition}</p>}
      </div>
      <Field id="note" label="Note" optional={form.condition !== 'damaged'} as="textarea" rows={3} maxLength={500} value={form.note} error={errors.note}
        placeholder="For example Scratch on the left door" onChange={(e) => setForm({ ...form, note: e.target.value })} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>{label}</button>
    </form>
  );
}

const Facts = ({ at, by, condition, note }) => (
  <dl className="details">
    <dt>When</dt><dd>{momentText(at)}</dd>
    <dt>By</dt><dd>{by}</dd>
    <dt>Condition</dt><dd>{CONDITIONS[condition]}</dd>
    {note && <><dt>Note</dt><dd className="pre-line">{note}</dd></>}
  </dl>
);

export default function CheckoutPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const url = `/api/v1/equipment/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = <Link to="/equipment" className="back-link">‹ Equipment</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const c = data.checkout;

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
  const send = (step, done) => (body, setErrors) => run(async () => {
    try {
      setData(await api(`${url}/${step}`, { method: 'POST', body }));
      toast(done);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      throw err;
    }
  });
  const grid = { url, noun: 'photo', busy, run, onChange: setData, empty: 'Take at least one photo. It shows the condition if there is a question later.' };

  return (
    <div className="screen narrow">
      {back}
      <h1>{c.assetName}</h1>
      <p className="muted">{c.assetNumber} · {c.projectName}</p>
      <p className={c.overdue ? 'field__error' : 'muted'}>{c.overdue ? 'Overdue. It was' : 'It is'} booked until {formatDay(c.dueBack)}.</p>
      {c.lateServices?.map((s) => <div key={s.title} className="info-box">{s.title} was due on {formatDay(s.dueOn)}. Tell the office.</div>)}
      <ErrorBox title={message} />
      <section className="card">
        <h2 className="card__title">Check-out</h2>
        <ReceiptGrid {...grid} receipts={c.outPhotos} folder="out-photos" canChange={c.status === 'preparing'} />
        {c.outAt && <Facts at={c.outAt} by={c.outBy} condition={c.outCondition} note={c.outNote} />}
        {c.status === 'preparing' && <ConditionForm key="out" label="Check out" busy={busy} onSend={send('out', 'Checked out')} />}
      </section>
      {['out', 'back'].includes(c.status) && (
        <section className="card">
          <h2 className="card__title">Check-in</h2>
          <ReceiptGrid {...grid} receipts={c.inPhotos} folder="in-photos" canChange={c.status === 'out'} />
          {c.inAt && <Facts at={c.inAt} by={c.inBy} condition={c.inCondition} note={c.inNote} />}
          {c.status === 'out' && <ConditionForm key="in" label="Check in" busy={busy} onSend={send('in', 'Checked in')} />}
        </section>
      )}
      {c.status === 'preparing' && (
        <button type="button" className="btn btn--link btn--block" disabled={busy} onClick={() => run(async () => { await api(url, { method: 'DELETE' }); toast('Cancelled'); navigate('/equipment'); })}>It doesn&apos;t go out</button>
      )}
    </div>
  );
}
