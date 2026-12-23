// Whole days from a to b ('YYYY-MM-DD')
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
export const daysText = (n) => (n === 1 ? '1 day' : `${n} days`);
