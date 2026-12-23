// The GST inside a price that includes it: 1/11 at 10%. Text for the box, or '' when there is no amount yet.
export function gstInside(amount) {
  const value = Number(String(amount).replace(/[$,\s]/g, ''));
  return value > 0 ? (Math.round((value * 100) / 11) / 100).toFixed(2) : '';
}
