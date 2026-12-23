// Write or change an expense for a job (H8): what was bought, the receipt, and how to get the money back
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { uploadReceipt } from '../../api/upload.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { gstInside } from '../expenses/expenseText.js';
import ReceiptPicker from '../expenses/ReceiptPicker.jsx';
import { dayBox } from '../time/hours.js';

const URL = '/api/v1/job-expenses';
const WAYS = [['claim', 'On my next progress claim'], ['separate', 'On its own']];

export default function JobExpenseFormPage() {
  const { jobId, id } = useParams();
  const { data, error } = useLoad(() => Promise.all([api(`${URL}/defaults`), id ? api(`${URL}/${id}`) : null]), [id]);
  const expense = data?.[1]?.expense;
  return (
    <div className="screen narrow">
      <Link to={id ? `/job-expenses/${id}` : `/jobs-for-others/${jobId}`} className="back-link">‹ {id ? 'Expense' : 'Job'}</Link>
      <h1>{id ? 'Change expense' : 'New expense'}</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data && (expense && expense.status !== 'draft'
        ? <div className="info-box">This expense was sent. Take it back to change it.</div>
        : <ExpenseForm jobId={jobId} expense={expense} details={data[0].paymentDetails} />)}
    </div>
  );
}

function ExpenseForm({ jobId, expense, details }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    spentOn: expense?.spentOn ?? dayBox(new Date()), description: expense?.description ?? '', amount: expense?.amount ?? '', gstAmount: expense?.gstAmount ?? null,
    payWith: expense?.payWith ?? 'claim', paymentDetails: expense?.paymentDetails ?? details,
  });
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(null); // the text on the button while saving
  const change = (k, value) => setForm((f) => ({ ...f, [k]: value }));
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => change(k, e.target.value) });
  const gstAmount = form.gstAmount ?? gstInside(form.amount); // our suggestion until they type their own

  async function save(e) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    if (!expense && !files.length) { setErrors({ receipt: 'Add a photo or PDF of the receipt' }); return; }
    setBusy('Saving…');
    let saved;
    try {
      const body = { ...form, gstAmount, paymentDetails: form.payWith === 'claim' ? null : form.paymentDetails };
      ({ expense: saved } = await api(expense ? `${URL}/${expense.id}` : `${URL}/job/${jobId}`, { method: expense ? 'PUT' : 'POST', body }));
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
      setBusy(null);
      return;
    }
    // The draft is saved now. If something fails from here on, it can be finished on the next screen.
    if (!expense) {
      try {
        for (const [i, file] of files.entries()) {
          setBusy(`Receipt ${i + 1} of ${files.length}…`);
          await uploadReceipt(`${URL}/${saved.id}`, file);
        }
        await api(`${URL}/${saved.id}/send`, { method: 'POST' });
        toast(form.payWith === 'claim' ? 'Saved for your next claim' : 'Expense sent');
      } catch (err) {
        toast(`Saved, but not sent yet. ${err.message}`);
      }
    }
    navigate(`/job-expenses/${saved.id}`, { replace: true });
  }

  return (
    <form onSubmit={save} noValidate>
      <ErrorBox title={message} />
      <section className="card">
        <Field {...field('spentOn')} label="Day on the receipt" type="date" />
        <Field {...field('description')} label="What did you buy?" maxLength={300} autoComplete="off" hint="For example: 4 tins of white paint" />
        <div className="row">
          <Field {...field('amount')} label="Total you paid" inputMode="decimal" autoComplete="off" />
          <Field {...field('gstAmount')} value={gstAmount} label="GST in it" inputMode="decimal" autoComplete="off" />
        </div>
        <p className="field__hint">The GST is usually 1/11 of the total. Type 0 if the receipt shows no GST.</p>
      </section>
      {!expense && <ReceiptPicker files={files} onChange={setFiles} error={errors.receipt} disabled={Boolean(busy)} />}
      <section className="card">
        <fieldset className="field">
          <legend>How do you want to be paid?</legend>
          <div className="radio-cards">
            {WAYS.map(([value, label]) => (
              <label key={value} className={form.payWith === value ? 'radio-card is-on' : 'radio-card'}>
                <input type="radio" name="payWith" value={value} checked={form.payWith === value} onChange={() => change('payWith', value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {form.payWith === 'separate' && <Field {...field('paymentDetails')} label="Where to send the money" as="textarea" rows={3} maxLength={500} hint="Account name, BSB and account number" />}
      </section>
      <button type="submit" className="btn btn--primary btn--block" disabled={Boolean(busy)}>{busy || (expense ? 'Save changes' : form.payWith === 'claim' ? 'Save for my next claim' : 'Send expense')}</button>
    </form>
  );
}
