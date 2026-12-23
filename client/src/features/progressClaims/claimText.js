// What a claim comes to, counted in whole cents with the same rules as the API, so the total on the screen is the total that is sent.
const cents = (v) => Math.round(Number(v) * 100);
const part = (value, percent) => Math.round((value * Math.round(percent * 10)) / 1000);
const text = (v) => (v / 100).toFixed(2);

export function estimate({ kind, summary, percent, gstRate, expenses = [] }) {
  const held = cents(summary.held);
  let work = 0;
  let retention = -held;
  let extra = 0; // expenses go on a claim for work, without retention
  if (kind === 'progress') {
    const soFar = part(cents(summary.price), Number(percent) || 0);
    work = soFar - cents(summary.claimed);
    retention = part(soFar, summary.retentionPct) - held;
    extra = expenses.reduce((sum, e) => sum + cents(e.amount), 0);
  }
  const subtotal = work - retention + extra;
  const gst = Math.round((subtotal * Math.round(gstRate * 100)) / 10_000);
  return { kind, workAmount: text(work), retentionAmount: text(retention), expenseLines: extra ? expenses : [], subtotal: text(subtotal), gstRate, gst: text(gst), total: text(subtotal + gst) };
}

export const claimName = (c) => (c.kind === 'retention' ? 'Retention' : `${c.percentDone}% done`);
