// The office's answers (F4, F5): approve or reject, then pay or say that the payment is delayed.
// reader: who is told, and can read a reason.
// url: the address of the thing to pay; its steps are url/approve, url/pay and so on.
import { useState } from 'react';
import { api } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import Field from '../../components/Field.jsx';
import { useToast } from '../../components/Toast.jsx';
import { money } from '../materials/money.js';
import { dayBox } from '../time/hours.js';

const today = () => dayBox(new Date());
const FORMS = {
  pay: { title: 'Mark as paid', button: 'Save as paid', done: 'Marked as paid', empty: () => ({ paidOn: today(), reference: '' }) },
  delay: { title: 'Payment delayed', button: 'Save the delay', done: 'Saved. They were told', empty: () => ({ expectedOn: '', reason: '' }) },
  reject: { title: 'Reject', button: 'Yes, reject it', done: 'Rejected', empty: () => ({ reason: '' }), danger: true },
};

export default function PaymentActions({ item, url, onChange, reader = 'The worker' }) {
  const toast = useToast();
  const [open, setOpen] = useState(null); // 'pay', 'delay' or 'reject'
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const show = (name) => { setOpen(name); setForm(name ? FORMS[name].empty() : {}); setErrors({}); setMessage(null); };
  const field = (k) => ({ id: k, value: form[k], error: errors[k], onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) });

  async function send(action, body, done) {
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      onChange(await api(`${url}/${action}`, { method: 'POST', body }));
      setOpen(null);
      toast(done);
    } catch (err) {
      if (err.fields) setErrors(err.fields);
      else setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (open) {
    const { title, button, done, danger } = FORMS[open];
    return (
      <form className="card" noValidate onSubmit={(e) => { e.preventDefault(); send(open, form, done); }}>
        <h2 className="card__title">{title}</h2>
        <ErrorBox title={message} />
        {open === 'pay' && (
          <>
            <p>Pay {money(item.total)} from your bank first. Buildora does not move money, it only remembers that you paid.</p>
            <Field {...field('paidOn')} label="Day you paid" type="date" />
            <Field {...field('reference')} label="Bank reference" autoComplete="off" maxLength={60} hint="For example the receipt number from your bank" />
          </>
        )}
        {open === 'delay' && <Field {...field('expectedOn')} label="New day you expect to pay" type="date" />}
        {open !== 'pay' && <Field {...field('reason')} label="Reason" autoComplete="off" maxLength={300} hint={`${reader} can read this`} />}
        <div className="row">
          <button type="button" className="btn btn--link" onClick={() => show(null)}>Go back</button>
          <button type="submit" className={`btn btn--${danger ? 'danger' : 'primary'}`} disabled={busy}>{button}</button>
        </div>
      </form>
    );
  }
  if (['rejected', 'withdrawn'].includes(item.status)) return null;
  return (
    <div className="payment-actions">
      <ErrorBox title={message} />
      {item.status === 'submitted' && <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={() => send('approve', {}, 'Approved')}>Approve {money(item.total)}</button>}
      {['approved', 'delayed'].includes(item.status) && (
        <>
          <button type="button" className="btn btn--primary btn--block" onClick={() => show('pay')}>Mark as paid</button>
          <button type="button" className="btn btn--secondary btn--block" onClick={() => show('delay')}>{item.status === 'delayed' ? 'Choose another day' : 'Payment delayed'}</button>
        </>
      )}
      {item.status === 'paid'
        ? <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => send('undo-pay', {}, 'Marked as not paid')}>Not paid after all</button>
        : <button type="button" className="btn btn--danger btn--block" onClick={() => show('reject')}>Reject</button>}
    </div>
  );
}
