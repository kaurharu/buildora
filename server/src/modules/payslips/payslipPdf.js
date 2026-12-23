// Draws a payslip as an A4 PDF, with everything Fair Work asks for. It only draws: the numbers come from the payslip.
import { dayText } from '../../lib/dates.js';
import { abnText, BOTTOM, GREY, LEFT, money, RIGHT, startPdf, TEAL, WIDTH } from '../../lib/pdf.js';

const COLUMNS = { hours: { x: 300, width: 55, align: 'right' }, rate: { x: 362, width: 80, align: 'right' }, amount: { x: 449, width: 98, align: 'right' } };

export function payslipPdf(slip) {
  const { text, rule, newPage, block, heightOf, finish } = startPdf({ title: `Payslip ${slip.workerName}, ${slip.payOn}`, author: slip.employerName });
  let y = text(slip.employerName, LEFT, 48, { bold: true, size: 18, color: TEAL, width: 330 }) + 4;
  if (slip.employerAbn) y = text(abnText(slip.employerAbn), LEFT, y, { color: GREY, width: 330 });
  let right = text('Payslip', 400, 48, { bold: true, size: 18, color: TEAL, width: RIGHT - 400, align: 'right' });
  right = text(slip.number, 400, right, { size: 11, color: GREY, width: RIGHT - 400, align: 'right' });
  y = Math.max(y, right) + 14;
  rule(y);
  y += 14;

  const half = WIDTH / 2 - 12;
  const middle = LEFT + WIDTH / 2 + 12;
  y = Math.max(block('Employee', [slip.workerName], LEFT, y, half), block('Date of payment', [dayText(slip.payOn)], middle, y, half)) + 12;
  y = block('Pay period', [`${dayText(slip.firstDay)} to ${dayText(slip.lastDay)}`], LEFT, y, WIDTH) + 18;

  const row = (cells, top, style = {}) => Math.max(...Object.entries(cells).map(([key, value]) => text(value, COLUMNS[key].x, top, { ...COLUMNS[key], ...style })));
  const tableHead = (top) => {
    text('Pay', LEFT, top, { bold: true, size: 9, color: TEAL });
    const end = row({ hours: 'Hours', rate: 'Hourly rate', amount: 'Amount' }, top, { bold: true, size: 9, color: TEAL });
    rule(end + 5);
    return end + 12;
  };
  const labelWidth = COLUMNS.hours.x - LEFT - 12;
  y = tableHead(y);
  for (const l of slip.lines.filter((line) => line.kind !== 'claim')) {
    const height = heightOf(l.label, labelWidth);
    if (y + height > BOTTOM) y = tableHead(newPage());
    text(l.label, LEFT, y, { width: labelWidth });
    row({ ...(l.minutes && { hours: (l.minutes / 60).toFixed(2), rate: money(l.rate) }), amount: money(l.amount) }, y);
    y += height + 6;
    rule(y);
    y += 8;
  }

  const claims = slip.lines.filter((l) => l.kind === 'claim');
  if (y + 220 + claims.length * 30 > BOTTOM) y = newPage();
  const sum = (label, value, bold) => {
    const end = text(label, 230, y, { bold, width: 200 });
    text(value, COLUMNS.amount.x, y, { ...COLUMNS.amount, bold });
    y = end + 5;
  };
  sum('Gross pay', money(slip.gross));
  sum('Income tax, paid to the ATO', `-${money(slip.tax)}`);
  for (const c of claims) sum(c.label, money(c.amount));
  sum('Net pay', money(slip.net), true);

  y += 14;
  y = Math.max(
    block('Super, paid on top of your pay', [`${money(slip.superAmount)} (${slip.superRate}%)`, `Fund: ${slip.superFund ?? 'not filled in'}`], LEFT, y, half),
    block(`This financial year, since ${dayText(slip.year.from)}`, [`Gross pay ${money(slip.year.gross)}`, `Income tax ${money(slip.year.tax)}`, `Super ${money(slip.year.superAmount)}`], middle, y, half),
  );
  return finish(`${slip.employerName} · Payslip ${slip.number} · ${slip.workerName}`);
}
