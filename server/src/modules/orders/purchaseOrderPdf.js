// Draws a purchase order as an A4 PDF (features 2.9 and 2.15). It only draws: the numbers come from the order.
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const font = (name) => fileURLToPath(new URL(`../../assets/fonts/${name}.otf`, import.meta.url));
const INK = '#1f2a2c';
const GREY = '#5b6b6e';
const TEAL = '#034247';
const LINE = '#d9dedb';

const LEFT = 48;
const RIGHT = 547; // A4 is 595 points wide
const WIDTH = RIGHT - LEFT;
const BOTTOM = 770; // the footer sits below this line

const COLUMNS = [
  { title: 'Item', x: LEFT, width: 215 },
  { title: 'Quantity', x: 270, width: 82, align: 'right' },
  { title: 'Unit price', x: 362, width: 95, align: 'right' },
  { title: 'Amount', x: 467, width: 80, align: 'right' },
];

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
const money = (text) => AUD.format(Number(text));
const abnText = (abn) => abn && `ABN ${abn.trim().replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4')}`;
export const TIMES = { any: '', morning: ', morning', afternoon: ', afternoon' };

export function dayText(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(y, m - 1, d)));
}

// order: the view the API returns; from: our business; to: the supplier; issuedOn: 'YYYY-MM-DD'
export function purchaseOrderPdf({ order, from, to, issuedOn }) {
  const doc = new PDFDocument({
    size: 'A4', bufferPages: true, margins: { top: 48, bottom: 0, left: LEFT, right: 48 },
    info: { Title: `Purchase order ${order.number}`, Author: from.businessName },
  });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('body', font('Inter-Regular'));
  doc.registerFont('bold', font('Inter-SemiBold'));

  const text = (value, x, y, { bold, size = 10, color = INK, ...options } = {}) => {
    doc.font(bold ? 'bold' : 'body').fontSize(size).fillColor(color).text(value, x, y, options);
    return doc.y;
  };
  const rule = (y) => doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(0.75).strokeColor(LINE).stroke();
  const newPage = () => {
    doc.addPage();
    return 48;
  };

  // A heading with lines under it; empty lines are left out. Returns where it ended.
  const block = (title, lines, x, y, width) => {
    let end = text(title, x, y, { size: 9, color: GREY, width }) + 3;
    lines.filter(Boolean).forEach((line, i) => {
      end = text(line, x, end, { bold: i === 0, width }) + 2;
    });
    return end;
  };

  // Top: who it is from, and which order it is
  const nameEnd = text(from.businessName, LEFT, 48, { bold: true, size: 18, color: TEAL, width: 290 });
  let y = nameEnd + 4;
  for (const line of [abnText(from.abn), from.address].filter(Boolean)) y = text(line, LEFT, y, { color: GREY, width: 290 }) + 2;
  let right = text('Purchase order', 350, 48, { size: 11, color: GREY, width: RIGHT - 350, align: 'right' });
  right = text(order.number, 350, right, { bold: true, size: 18, color: TEAL, width: RIGHT - 350, align: 'right' });
  if (order.status === 'draft') right = text('DRAFT, not sent yet', 350, right + 2, { bold: true, color: '#b3261e', width: RIGHT - 350, align: 'right' });
  y = Math.max(y, right) + 14;
  rule(y);
  y += 14;

  const half = WIDTH / 2 - 12;
  const middle = LEFT + WIDTH / 2 + 12;
  y = Math.max(
    block('Supplier', [to.businessName, abnText(to.abn), to.contactName, to.email, to.phone, to.address], LEFT, y, half),
    block('Deliver to', [order.projectName, order.deliveryAddress || 'Address to be confirmed'], middle, y, half),
  ) + 12;
  y = Math.max(
    block('Deliver on', [dayText(order.deliverOn) + TIMES[order.timeOfDay]], LEFT, y, half),
    block('Order date', [dayText(issuedOn), order.createdByName && `Raised by ${order.createdByName}`], middle, y, half),
  ) + 18;

  const tableHead = (top) => {
    let end = top;
    for (const c of COLUMNS) end = Math.max(end, text(c.title, c.x, top, { bold: true, size: 9, color: TEAL, width: c.width, align: c.align }));
    rule(end + 5);
    return end + 12;
  };

  y = tableHead(y);
  for (const i of order.items) {
    const cells = [
      i.name,
      `${Number(i.quantity)} ${i.unit}`,
      i.unitPrice === null ? 'Please quote' : `${money(i.unitPrice)}\n${i.priceIncludesGst ? 'incl. GST' : 'excl. GST'}`,
      i.lineTotal === null ? '' : money(i.lineTotal),
    ];
    doc.font('body').fontSize(10);
    const height = Math.max(...cells.map((cell, n) => doc.heightOfString(cell, { width: COLUMNS[n].width })));
    if (y + height > BOTTOM) y = tableHead(newPage()); // the column titles repeat on every page
    cells.forEach((cell, n) => text(cell, COLUMNS[n].x, y, { width: COLUMNS[n].width, align: COLUMNS[n].align }));
    y += height + 6;
    rule(y);
    y += 8;
  }

  // Totals stay together
  if (y + 80 > BOTTOM) y = newPage();
  for (const [label, value, bold] of [['Subtotal excl. GST', order.subtotal], ['GST', order.gst], ['Total incl. GST', order.total, true]]) {
    text(label, 300, y, { bold, width: 150 });
    y = text(money(value), 447, y, { bold, width: 100, align: 'right' }) + 5;
  }
  if (order.unpricedCount > 0) {
    y = text('Items marked “Please quote” are not in the total.', 300, y, { size: 9, color: GREY, width: RIGHT - 300, align: 'right' }) + 5;
  }

  if (order.notes) {
    doc.font('body').fontSize(10);
    if (y + 40 + doc.heightOfString(order.notes, { width: WIDTH }) > BOTTOM) y = newPage();
    y = text('Notes', LEFT, y + 12, { size: 9, color: GREY }) + 3;
    text(order.notes, LEFT, y, { width: WIDTH });
  }

  // Now that the number of pages is known, go back and number them
  const { count } = doc.bufferedPageRange();
  for (let n = 0; n < count; n += 1) {
    doc.switchToPage(n);
    text(`${from.businessName} · ${order.number}`, LEFT, 795, { size: 8, color: GREY, width: 350, lineBreak: false });
    text(`Page ${n + 1} of ${count}`, 447, 795, { size: 8, color: GREY, width: 100, align: 'right', lineBreak: false });
  }
  doc.end();
  return finished;
}
