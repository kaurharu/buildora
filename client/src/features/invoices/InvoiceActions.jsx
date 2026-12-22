// After an invoice is issued (K1): mark it as paid, undo that, or cancel it with a reason
import { useState } from 'react';
import { api } from '../../api/client.js';
import Field from '../../components/Field.jsx';
import ErrorBox from '../../components/ErrorBox.jsx';

// Today as the date field wants it: "2027-01-05"
function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export default function InvoiceActions({ invoice, onChange }) {
  const [open, setOpen] = useState(null); // 'paid' or 'cancel'
  const [paidOn, setPaidOn] = useState(today);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function send(path, options) {
    setErrors({});
    setMessage(null);
    setBusy(true);
    try {
      onChange(await api(`/api/v1/invoices/${invoice.id}/${path}`, options));
      setOpen(null);
    } catch (err) {
      setErrors(err.fields || {});
      if (!err.fields) setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }
  const submit = (e) => {
    e.preventDefault();
    if (open === 'paid') send('paid', { method: 'POST', body: { paidOn } });
    else send('cancel', { method: 'POST', body: { reason } });
  };

  if (invoice.status === 'paid') {
    return (
      <>
        <ErrorBox title={message} />
        <button type="button" className="btn btn--secondary btn--block" disabled={busy} onClick={() => send('paid', { method: 'DELETE' })}>Not paid after all</button>
      </>
    );
  }
  if (!open) {
    return (
      <>
        <button type="button" className="btn btn--primary btn--block" onClick={() => setOpen('paid')}>Mark as paid</button>
        <button type="button" className="btn btn--danger btn--block" onClick={() => setOpen('cancel')}>Cancel this invoice</button>
      </>
    );
  }
  return (
    <form className="card" onSubmit={submit} noValidate>
      <ErrorBox title={message} />
      {open === 'paid'
        ? <Field id="paidOn" label="Day the full amount arrived" type="date" value={paidOn} error={errors.paidOn} onChange={(e) => setPaidOn(e.target.value)} />
        : (
          <>
            <p>{invoice.number} keeps its number and stays in the list as cancelled. This cannot be undone.</p>
            <Field id="reason" label="Reason, which the client can read" as="textarea" rows={3} maxLength={500} value={reason} error={errors.reason} onChange={(e) => setReason(e.target.value)} />
          </>
        )}
      <div className="row">
        <button type="button" className="btn btn--link" onClick={() => { setOpen(null); setErrors({}); }}>Go back</button>
        <button type="submit" className={`btn btn--${open === 'paid' ? 'primary' : 'danger'}`} disabled={busy}>{open === 'paid' ? 'Save as paid' : 'Yes, cancel it'}</button>
      </div>
    </form>
  );
}
