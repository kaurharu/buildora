// Words and sums shared by the quote screens
export const STATUS_LABELS = { draft: 'Draft', sent: 'Sent', accepted: 'Accepted', declined: 'Declined' };
export const STATUS_CHIPS = { draft: 'archived', sent: 'pending', accepted: 'active', declined: 'suspended' };

const number = (text) => Number(String(text ?? '').replace(/[$,%\s]/g, '')) || 0;

// A live total while typing, in whole cents. The API works out the final one the same way.
export function estimate(lines, markupPct, gstRate) {
  const factor = 1000 + Math.round(number(markupPct) * 10); // 12.5% -> 1125, so everything stays a whole number
  let cost = 0;
  let subtotal = 0;
  const prices = lines.map((l) => {
    const cents = Math.round(number(l.costAmount) * 100);
    const price = Math.round((cents * factor) / 1000);
    cost += cents;
    subtotal += price;
    return price / 100;
  });
  const gst = Math.round((subtotal * gstRate) / 100);
  return { prices, cost: cost / 100, profit: (subtotal - cost) / 100, subtotal: subtotal / 100, gst: gst / 100, total: (subtotal + gst) / 100 };
}

// A moment such as "2026-12-22T07:00:00Z" as the reader's own day
export const localDay = (moment) => new Date(moment).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });

// The same statuses in the client's words
export function clientStatus({ status, expired }) {
  if (expired) return ['archived', 'Expired'];
  return status === 'sent' ? ['pending', 'Waiting for you'] : [STATUS_CHIPS[status], STATUS_LABELS[status]];
}
