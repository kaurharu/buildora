// Words and sums shared by the order screens
export const STATUS_LABELS = { draft: 'Draft', sent: 'Sent', replied: 'Replied', confirmed: 'Confirmed', dispatched: 'Dispatched', delivered: 'Delivered' };
export const STATUS_CHIPS = { draft: 'archived', sent: 'pending', replied: 'pending', confirmed: 'active', dispatched: 'active', delivered: 'active' };
export const TIMES = [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon']];

// Dollar amounts in the supplier's latest answer that are nowhere on the order: probably a new price
export function newPrices(emails, order) {
  const latest = emails.findLast((e) => e.direction === 'in' && !e.automatic);
  if (!latest) return [];
  const known = new Set([order.subtotal, order.gst, order.total, ...order.items.flatMap((i) => [i.unitPrice, i.lineTotal])].filter((v) => v !== null).map(Number));
  const found = [...latest.body.matchAll(/\$\s?(\d[\d,]*(?:\.\d{1,2})?)/g)].map((m) => Number(m[1].replace(/,/g, '')));
  return [...new Set(found)].filter((amount) => !known.has(amount));
}

export const dayText = (date) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

export function deliveryText({ deliverOn, timeOfDay }) {
  const day = dayText(deliverOn);
  return timeOfDay === 'any' ? day : `${day}, ${timeOfDay}`;
}

// "120.00" -> "120", "2.50" -> "2.5"
export const quantityText = (q) => String(Number(q));

// What went wrong with one delivered item, or null
export function problemText({ quantity, received, damaged, unit }) {
  const short = (Math.round(quantity * 100) - Math.round(received * 100)) / 100;
  return [short > 0 && `Short ${short} ${unit}`, damaged > 0 && `Damaged ${quantityText(damaged)} ${unit}`].filter(Boolean).join(' · ') || null;
}

// A live total while ticking items, in whole cents. The API works out the final one the same way.
export function estimate(lines, gstRate) {
  let subtotal = 0;
  let gst = 0;
  for (const { quantity, unitPrice, priceIncludesGst } of lines) {
    if (unitPrice === null || !(Number(quantity) > 0)) continue;
    const line = Math.round((Math.round(Number(quantity) * 100) * Math.round(Number(unitPrice) * 100)) / 100);
    const withoutGst = priceIncludesGst ? Math.round((line * 100) / (100 + gstRate)) : line;
    subtotal += withoutGst;
    gst += priceIncludesGst ? line - withoutGst : Math.round((line * gstRate) / 100);
  }
  return { subtotal: subtotal / 100, gst: gst / 100, total: (subtotal + gst) / 100 };
}
