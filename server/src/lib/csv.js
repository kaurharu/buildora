// One line of a CSV file. A spreadsheet would run a text that starts like a formula, so those get an apostrophe.
function text(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString();
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
const cell = (v) => {
  const s = text(v);
  const isNumber = /^-?\d+(\.\d+)?$/.test(s);
  return `"${(isNumber ? s : s.replace(/^[=+\-@\t\r]/, "'$&")).replaceAll('"', '""')}"`;
};
export const csvLine = (values) => `${values.map(cell).join(',')}\r\n`;
export const CSV_START = '\uFEFF'; // tells Excel that names can have accents
