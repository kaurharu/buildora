// My Invoices (F3): an ABN worker turns approved hours into an invoice
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { usePages } from '../../hooks/usePages.js';
import { useToast } from '../../components/Toast.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { hoursText } from '../time/hours.js';
import BilledHours from './BilledHours.jsx';
import InvoiceCards from './InvoiceCards.jsx';

const URL = '/api/v1/worker-invoices';

function NewInvoice({ bill, reload }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ dueOn: bill.dueOn, paymentDetails: bill.paymentDetails, note: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function send(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      const { invoice } = await api(URL, { method: 'POST', body: { ...form, total: bill.total } });
      toast('Invoice sent');
      navigate(`/worker-invoices/${invoice.id}`);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(false);
      if (err.code === 'HOURS_CHANGED') reload();
    }
  }

  return (
    <form className="card" onSubmit={send} noValidate>
      <h2 className="card__title">Ready to invoice</h2>
      <ErrorBox title={message} />
      <BilledHours lines={bill.hours} bill={bill} />
      {bill.gstRate === 0 && <p className="muted small">No GST is added. If you are registered for GST, tick it in <Link to="/profile">My profile</Link>, Business.</p>}
      <Field {...field('dueOn')} label="Pay by" type="date" />
      <Field {...field('paymentDetails')} label="How to pay you" as="textarea" rows={3} maxLength={500} hint="Account name, BSB and account number. Buildora fills this in next time." />
      <Field {...field('note')} label="Note" optional autoComplete="off" maxLength={1000} />
      <button type="submit" className="btn btn--primary btn--block" disabled={busy}>Send invoice for {money(bill.total)}</button>
    </form>
  );
}

export default function MyInvoicesPage() {
  const { data: bill, error, reload } = useLoad(() => api(`${URL}/ready`));
  const list = usePages(URL);
  if (error && !bill) return <div className="screen"><h1>My Invoices</h1><p className="field__error">{error.message}</p></div>;
  if (!bill) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <h1>My Invoices</h1>
      {!bill.hasAbn && <div className="info-box"><span>An invoice needs your ABN. Add it in <Link to="/profile">My profile</Link>, Business.</span></div>}
      {bill.withoutRate > 0 && <div className="info-box">Some approved hours have no pay rate yet. Ask your office to add it, then they appear here.</div>}
      {bill.hasAbn && bill.hours.length > 0 && <NewInvoice bill={bill} reload={reload} />}
      {bill.hours.length === 0 && <div className="card empty"><strong>Nothing to invoice</strong><p className="muted">Your hours appear here once the office approves them.</p></div>}
      {bill.waitingMinutes > 0 && <p className="muted">{hoursText(bill.waitingMinutes)} still waiting for approval.</p>}
      <h2 className="form-section">Sent invoices</h2>
      <InvoiceCards list={list} empty="No invoices yet." />
    </div>
  );
}
