// What a progress claim comes to (H4). Everything is counted in whole cents.
// A claim says how much of the WHOLE job is done. The earlier claims are taken off, so small roundings can never add up
// to a wrong end: at 100% the claims together are exactly the agreed price.
export const cents = (text) => Math.round(Number(text) * 100);
export const text = (value) => (value / 100).toFixed(2);
// percent has one decimal at most, so tenths are whole numbers
const part = (value, percent) => Math.round((value * Math.round(percent * 10)) / 1000);

const withGst = (work, retention, gstRate) => {
  const subtotal = work - retention;
  const gst = Math.round((subtotal * Math.round(gstRate * 100)) / 10_000);
  return { work, retention, subtotal, gst, total: subtotal + gst };
};

// claimed and held: the work and the retention of all earlier claims that still count
export function progressAmounts({ price, retentionPct, claimed, held, percent, gstRate }) {
  const workSoFar = part(price, percent);
  return withGst(workSoFar - claimed, part(workSoFar, retentionPct) - held, gstRate);
}

export const retentionAmounts = ({ held, gstRate }) => withGst(0, -held, gstRate);
