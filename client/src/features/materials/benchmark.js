// The hints next to an item in the order form (E10). All prices are compared without GST.
import { money } from './money.js';

const SMALL = 2; // percent; a smaller difference is not worth a message

export const withoutGst = (price, includesGst, gstRate) => (includesGst ? Number(price) / (1 + gstRate / 100) : Number(price));

export function priceHints(material, benchmark, gstRate, supplierId) {
  if (!benchmark) return [];
  const { usual, offers } = benchmark;
  const hints = [];
  const known = material.unitPrice !== null && material.unitPrice !== undefined;
  const now = known ? withoutGst(material.unitPrice, material.priceIncludesGst, gstRate) : null;
  if (usual) {
    const base = `${money(usual.price)} excl. GST`;
    const percent = known && Number(usual.price) > 0 ? Math.round((now / usual.price - 1) * 100) : 0;
    if (!known) hints.push({ text: `You usually pay ${base}.` });
    else if (percent >= SMALL) hints.push({ warn: true, text: `${percent}% more than you usually pay (${base}).` });
    else if (percent <= -SMALL) hints.push({ text: `${-percent}% less than you usually pay (${base}).` });
    else hints.push({ text: `About what you usually pay (${base}).` });
  }
  const other = offers.find((o) => o.supplierId !== supplierId); // offers come cheapest first
  if (other && known && Number(other.price) < now * (1 - SMALL / 100)) {
    hints.push({ warn: true, text: `Cheaper at ${other.supplierName}: ${money(other.price)} excl. GST.` });
  }
  return hints;
}
