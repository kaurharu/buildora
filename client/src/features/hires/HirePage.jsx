// One hire (G4): from the question to the price, the booking and the return
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import CostCodePicker from '../../components/CostCodePicker.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { Stars, StarPicker } from '../ratings/Stars.jsx';
import { dayBox } from '../time/hours.js';
import { daysText, periodText, statusOf } from './hireText.js';

function useForm(start, onSend) {
  const [form, setForm] = useState(start);
  const [errors, setErrors] = useState({});
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });
  const submit = (e) => { e.preventDefault(); setErrors({}); onSend(form, setErrors); };
  return { form, setForm, errors, field, submit };
}

function QuoteForm({ hire, busy, onSend }) {
  const { field, submit } = useForm({ dayRate: hire.dayRate ?? '', deliveryFee: hire.deliveryFee ?? '' }, onSend);
  return (
    <form onSubmit={submit} noValidate>
      <Field {...field('dayRate')} label="Price per day without GST (AUD)" inputMode="decimal" placeholder="0.00" autoComplete="off" />
      <Field {...field('deliveryFee')} label="Delivery and pick-up without GST (AUD)" inputMode="decimal" placeholder="0.00" autoComplete="off" />
      <button type="submit" className="btn btn--secondary btn--block" disabled={busy}>Save price</button>
    </form>
  );
}

function ReturnForm({ busy, onSend }) {
  const { form, setForm, errors, field, submit } = useForm({ returnedOn: dayBox(new Date()), rating: null, ratingNote: '' }, onSend);
  return (
    <form onSubmit={submit} noValidate>
      <Field {...field('returnedOn')} label="Returned on" type="date" />
      <StarPicker name="rating" label="How was this company?" value={form.rating} onChange={(rating) => setForm((f) => ({ ...f, rating }))} error={errors.rating} />
      <Field {...field('ratingNote')} label="Note" optional as="textarea" rows={2} maxLength={500} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>It is returned</button>
    </form>
  );
}

export default function HirePage() {
  const { id } = useParams();
  const toast = useToast();
  const url = `/api/v1/hires/${id}`;
  const { data, error, setData } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = <Link to="/hires" className="back-link">‹ Hire</Link>;
  if (error) return <div className="screen">{back}<p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const h = data.hire;
  const [chip, text] = statusOf(h);
  const running = ['booked', 'returned'].includes(h.status);

  // A hire that has started costs money, so it can only be returned
  const canCancel = ['draft', 'requested', 'quoted'].includes(h.status) || (h.status === 'booked' && h.firstDay > dayBox(new Date()));

  const send = (path, method, done) => async (body, setErrors) => {
    setBusy(true);
    setMessage(null);
    try {
      setData(await api(`${url}/${path}`, { method, body }));
      toast(done);
    } catch (err) {
      if (err.fields && setErrors) setErrors(err.fields);
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen narrow">
      {back}
      <div className="screen__head"><h1>{h.machine}</h1><span className={`status-chip status-chip--${chip}`}>{text}</span></div>
      <ErrorBox title={message} />
      {h.overdue && <div className="info-box">The last day was {formatDay(h.lastDay)}. Each day costs {money(h.dayRate)} more until you return it.</div>}
      <section className="card">
        <dl className="details">
          <dt>Company</dt><dd><Link to={`/suppliers/${h.supplierId}`}>{h.supplierName}</Link>{h.supplierPhone && ` · ${h.supplierPhone}`}</dd>
          <dt>Project</dt><dd><Link to={`/projects/${h.projectId}`}>{h.projectName}</Link></dd>
          <dt>Days</dt><dd>{periodText(h)} ({daysText(h.days)})</dd>
          {h.askedAt && <><dt>Asked</dt><dd>{formatDay(dayBox(new Date(h.askedAt)))}{h.askedEmail && `, ${h.askedEmail}`}</dd></>}
          <dt>Cost code</dt><dd><CostCodePicker path={`${url}/cost-code`} costCodeId={h.costCodeId} costCode={h.costCode} onChange={setData} /></dd>
          {h.notes && <><dt>Notes</dt><dd className="pre-line">{h.notes}</dd></>}
        </dl>
        {h.status === 'draft' && <Link to={`/hires/${id}/edit`}>Change</Link>}
      </section>

      {h.status === 'draft' && <Link className="btn btn--primary btn--block" to={`/hires/${id}/email`}>Ask for a price</Link>}

      {h.status !== 'cancelled' && (
        <section className="card">
          <h2 className="card__title">Price</h2>
          {h.total && (
            <dl className="details">
              <dt>{daysText(h.days)} × {money(h.dayRate)}</dt><dd>{money(h.days * h.dayRate)}</dd>
              <dt>Delivery</dt><dd>{money(h.deliveryFee)}</dd>
              <dt>Total without GST</dt><dd><strong>{money(h.total)}</strong></dd>
              {running && <><dt>Cost until {h.returnedOn ? 'the return' : 'today'}</dt><dd>{money(h.spent)}</dd></>}
            </dl>
          )}
          {!running && <QuoteForm key={h.status} hire={h} busy={busy} onSend={send('quote', 'PUT', 'Price saved')} />}
          {h.status === 'quoted' && <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => send('book', 'POST', 'Booked')({ dayRate: h.dayRate, deliveryFee: h.deliveryFee })}>Book it for {money(h.total)}</button>}
        </section>
      )}

      {h.status === 'booked' && <section className="card"><h2 className="card__title">Return</h2><ReturnForm busy={busy} onSend={send('return', 'POST', 'Returned')} /></section>}
      {h.rating && <section className="card"><h2 className="card__title">Your rating</h2><p><Stars value={h.rating} /></p>{h.ratingNote && <p className="pre-line">{h.ratingNote}</p>}</section>}
      {canCancel && <button type="button" className="btn btn--danger btn--block" disabled={busy} onClick={() => send('cancel', 'POST', 'Cancelled')()}>Cancel this hire</button>}
    </div>
  );
}
