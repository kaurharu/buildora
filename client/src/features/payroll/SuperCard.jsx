// The super of a finalised pay run: when it has to be there, and whether it was sent
import { useState } from 'react';
import Field from '../../components/Field.jsx';
import { money } from '../materials/money.js';
import { formatDay } from '../projects/labels.js';
import { dayBox } from '../time/hours.js';

export default function SuperCard({ run, busy, error, onSave }) {
  const today = dayBox(new Date());
  const [paidOn, setPaidOn] = useState(today);
  const amount = money(run.totals.superAmount);
  if (run.superPaidOn) {
    return (
      <section className="card">
        <h2 className="card__title">Super {amount}</h2>
        <p>Paid on {formatDay(run.superPaidOn)}.</p>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => onSave(null)}>Not paid after all</button>
      </section>
    );
  }
  return (
    <form className="card" noValidate onSubmit={(e) => { e.preventDefault(); onSave(paidOn); }}>
      <h2 className="card__title">Super {amount}</h2>
      <p>
        {run.superDueOn < today ? 'It had' : 'It has'} to reach the funds by <strong>{formatDay(run.superDueOn)}</strong>, 7 business days after the payday.
        A payment can take a few days, so send it early.
      </p>
      <Field id="paidOn" label="Day you paid it" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} error={error} />
      <button type="submit" className="btn btn--primary" disabled={busy}>The super is paid</button>
    </form>
  );
}
