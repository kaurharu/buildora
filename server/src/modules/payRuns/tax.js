// Income tax kept back from pay (F10), worked out the way the ATO describes it.
// Everything is counted in whole numbers, so nothing is lost to rounding on the way.

const whole = (value, decimals) => Math.round(Number(value) * 10 ** decimals);

// grossCents: the pay of the whole period. rows: the table of one scale, [{ below, a, b }], lowest first.
// Returns whole dollars.
export function taxOn(grossCents, weeks, scale, rows) {
  const dollars = Math.floor(grossCents / 100);
  if (scale === 'no_tfn') return Math.floor((dollars * whole(rows[0].a, 4)) / 10_000);
  // Two weeks: the tax of one average week, twice. The ATO adds 99 cents to the whole dollars of a week.
  const week = Math.floor(dollars / weeks);
  const { a, b } = rows.find((r) => week + 0.99 < Number(r.below));
  const tax = (whole(a, 4) * (week * 100 + 99) - whole(b, 4) * 100) / 1_000_000;
  return Math.max(0, Math.floor(tax + 0.5)) * weeks;
}

// 1 July of the financial year a day is in
export const yearStart = (date) => `${Number(date.slice(0, 4)) - (date.slice(5) < '07-01' ? 1 : 0)}-07-01`;
