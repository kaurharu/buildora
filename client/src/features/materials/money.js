// Prices arrive as text ("1250.50"), exactly as the database stores them
const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });

export const money = (value) => AUD.format(value);

export function priceText({ unitPrice, unit, priceIncludesGst }) {
  if (unitPrice === null || unitPrice === undefined) return 'No price yet';
  return `${AUD.format(unitPrice)} per ${unit} ${priceIncludesGst ? 'incl. GST' : 'excl. GST'}`;
}
