// The answer to a variation (D2, D4). The client approves or declines the price; the builder can reject it with a reason,
// or record the approval when the client agreed outside the app.
import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../components/Toast.jsx';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { localDay } from '../quotes/quoteText.js';
import { daysText } from './variationText.js';

const CLIENT = {
  accept: { button: 'Approve this change', confirm: 'Yes, approve', style: 'primary' },
  decline: { button: 'Decline', confirm: 'Yes, decline', style: 'danger', label: 'Reason', optional: true, hint: 'Your builder sees this.' },
};
const BUILDER = {
  approve: { button: 'Client agreed outside Buildora', confirm: 'Record approval', style: 'primary', label: 'How did the client agree?', hint: 'For example: signed on site, 22 December. The client sees this.' },
  reject: { button: 'Reject this change', confirm: 'Yes, reject', style: 'danger', label: 'Reason', hint: 'The client sees this.' },
};

export function DecisionNote({ variation: v }) {
  if (!v.decidedAt) return null;
  return (
    <div className="info-box">
      <div>
        <strong>{v.decidedByName} {v.status} this change on {localDay(v.decidedAt)}</strong>
        {v.decisionReason && <p className="variation-text">{v.decisionReason}</p>}
      </div>
    </div>
  );
}

export default function Decision({ variation: v, isClient, onChange, onReload }) {
  const toast = useToast();
  const [asking, setAsking] = useState(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const priced = v.status === 'priced';
  if (!v.canChange || (!priced && (isClient || v.status !== 'requested'))) return null;
  const choices = isClient ? CLIENT : BUILDER;
  const chosen = choices[asking];

  async function answer() {
    setBusy(true);
    setError(null);
    try {
      const body = { ...(asking !== 'reject' && { pricedAt: v.pricedAt }), ...(chosen.label && { reason }) };
      onChange((await api(`/api/v1/variations/${v.id}/${asking}`, { method: 'POST', body })).variation);
    } catch (err) {
      setBusy(false);
      if (err.fields?.reason) return setError(err.fields.reason);
      toast(err.message);
      setAsking(null);
      if (err.code === 'PRICE_CHANGED') onReload();
    }
  }

  if (chosen) {
    return (
      <div className="card">
        {asking === 'accept' && <p>Approve {v.title}? You agree to pay {money(v.total)}{v.gstRate > 0 && ' incl. GST'}. {daysText(v.extraDays)}.</p>}
        {chosen.label && <Field id="reason" label={chosen.label} optional={chosen.optional} as="textarea" rows={3} maxLength={1000} value={reason} error={error} hint={chosen.hint} onChange={(e) => setReason(e.target.value)} />}
        <div className="row">
          <button type="button" className="btn btn--link" onClick={() => { setAsking(null); setError(null); }}>Go back</button>
          <button type="button" className={`btn btn--${chosen.style}`} disabled={busy} onClick={answer}>{chosen.confirm}</button>
        </div>
      </div>
    );
  }
  return Object.entries(choices).filter(([key]) => priced || key === 'reject').map(([key, c]) => (
    <button key={key} type="button" className={`btn btn--block btn--${key === 'accept' ? 'primary' : 'secondary'}`} onClick={() => setAsking(key)}>{c.button}</button>
  ));
}
