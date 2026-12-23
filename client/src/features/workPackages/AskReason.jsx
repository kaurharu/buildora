// "Are you sure?" with a reason, for declining and cancelling a job
import { useState } from 'react';
import Field from '../../components/Field.jsx';

export default function AskReason({ title, text, submitLabel, required = false, hint, busy, onSend, onCancel }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  function submit(e) {
    e.preventDefault();
    if (required && !reason.trim()) setError('Write a short reason');
    else onSend(reason);
  }
  return (
    <form className="card confirm" onSubmit={submit} noValidate>
      <strong>{title}</strong>
      <p className="muted">{text}</p>
      <Field id="reason" label="Reason" optional={!required} maxLength={500} value={reason} error={error} onChange={(e) => setReason(e.target.value)} hint={hint} />
      <div className="row">
        <button type="button" className="btn btn--link" onClick={onCancel}>Back</button>
        <button type="submit" className="btn btn--danger" disabled={busy}>{submitLabel}</button>
      </div>
    </form>
  );
}
