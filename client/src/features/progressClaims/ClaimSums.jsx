// How a claim adds up: the work, minus the retention, plus expenses and GST
import { Fragment } from 'react';
import { money } from '../materials/money.js';

export default function ClaimSums({ claim: c }) {
  return (
    <dl className="details order-sums">
      {c.kind === 'progress' ? (
        <>
          <dt>Work in this claim</dt><dd>{money(c.workAmount)}</dd>
          {Number(c.retentionAmount) > 0 && <><dt>Retention kept back</dt><dd>{money(-c.retentionAmount)}</dd></>}
          {c.expenseLines?.map((e) => <Fragment key={e.id}><dt>Expense: {e.description}</dt><dd>{money(e.amount)}</dd></Fragment>)}
        </>
      ) : <><dt>Retention to pay out</dt><dd>{money(c.subtotal)}</dd></>}
      {c.gstRate > 0 && <><dt>GST {c.gstRate}%</dt><dd>{money(c.gst)}</dd></>}
      <dt>Total</dt><dd>{money(c.total)}</dd>
    </dl>
  );
}
