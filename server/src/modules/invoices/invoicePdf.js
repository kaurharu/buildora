// Draws an invoice as an A4 PDF. It only draws: the words and numbers come from the invoice.
import { dayText } from '../../lib/dates.js';
import { abnText, BOTTOM, GREY, LEFT, money, RIGHT, startPdf, TEAL, WIDTH } from '../../lib/pdf.js';

const AMOUNT = { x: 437, width: 110, align: 'right' };

// invoice: the view the API returns
export function invoicePdf(invoice) {
  const { seller, title } = invoice;
  const name = invoice.number || 'Draft';
  const { text, rule, newPage, block, heightOf, finish } = startPdf({ title: `${title} ${name}`, author: seller.name });

  let y = text(seller.name, LEFT, 48, { bold: true, size: 18, color: TEAL, width: 290 }) + 4;
  for (const line of [abnText(seller.abn), seller.address].filter(Boolean)) y = text(line, LEFT, y, { color: GREY, width: 290 }) + 2;
  let right = text(title, 350, 48, { bold: true, size: 18, color: TEAL, width: RIGHT - 350, align: 'right' });
  right = text(name, 350, right, { size: 11, color: GREY, width: RIGHT - 350, align: 'right' });
  if (invoice.status === 'draft') right = text('DRAFT, not issued yet', 350, right + 2, { bold: true, color: '#b3261e', width: RIGHT - 350, align: 'right' });
  if (invoice.status === 'paid') right = text(`PAID on ${dayText(invoice.paidOn)}`, 350, right + 2, { bold: true, color: TEAL, width: RIGHT - 350, align: 'right' });
  if (invoice.status === 'cancelled') right = text(`CANCELLED on ${dayText(invoice.cancelledOn)}`, 350, right + 2, { bold: true, color: '#b3261e', width: RIGHT - 350, align: 'right' });
  y = Math.max(y, right) + 14;
  rule(y);
  y += 14;

  const half = WIDTH / 2 - 12;
  const middle = LEFT + WIDTH / 2 + 12;
  y = Math.max(block('Bill to', [invoice.buyerName], LEFT, y, half), block('For work at', [invoice.jobName, invoice.jobAddress], middle, y, half)) + 12;
  y = Math.max(
    block('Date issued', [invoice.issuedOn ? dayText(invoice.issuedOn) : 'Not issued yet'], LEFT, y, half),
    block('Pay by', [dayText(invoice.dueOn)], middle, y, half),
  ) + 18;

  const tableHead = (top) => {
    text('Description', LEFT, top, { bold: true, size: 9, color: TEAL });
    const end = text(invoice.gstRate > 0 ? 'Amount excl. GST' : 'Amount', AMOUNT.x, top, { ...AMOUNT, bold: true, size: 9, color: TEAL });
    rule(end + 5);
    return end + 12;
  };
  const lineWidth = AMOUNT.x - LEFT - 16;
  y = tableHead(y);
  for (const l of invoice.lines) {
    const height = heightOf(l.description, lineWidth);
    if (y + height > BOTTOM) y = tableHead(newPage()); // the column titles repeat on every page
    text(l.description, LEFT, y, { width: lineWidth });
    text(money(l.amount), AMOUNT.x, y, AMOUNT);
    y += height + 6;
    rule(y);
    y += 8;
  }

  // Totals stay together
  if (y + 100 > BOTTOM) y = newPage();
  const sums = invoice.gstRate > 0
    ? [['Subtotal excl. GST', invoice.subtotal], [`GST ${invoice.gstRate}%`, invoice.gst], ['Total incl. GST', invoice.total, true]]
    : [['Total', invoice.total, true]];
  for (const [label, value, bold] of sums) {
    text(label, 300, y, { bold, width: 130 });
    y = text(money(value), AMOUNT.x, y, { ...AMOUNT, bold }) + 5;
  }
  y = text(invoice.gstRate > 0 ? 'GST applies to every item on this invoice.' : 'No GST has been charged.', 300, y, { size: 9, color: GREY, width: RIGHT - 300, align: 'right' }) + 5;

  const toPay = ['draft', 'issued'].includes(invoice.status);
  for (const [heading, value] of [['How to pay', toPay && invoice.paymentDetails && `${invoice.paymentDetails}${invoice.number ? `\nReference: ${invoice.number}` : ''}`], ['Notes', invoice.notes]]) {
    if (!value) continue;
    if (y + 40 + heightOf(value, WIDTH) > BOTTOM) y = newPage();
    y = text(heading, LEFT, y + 12, { size: 9, color: GREY }) + 3;
    y = text(value, LEFT, y, { width: WIDTH });
  }
  return finish(`${seller.name} · ${name}`);
}
