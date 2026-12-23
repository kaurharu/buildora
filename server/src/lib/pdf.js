// The shared look of our A4 documents: fonts, colours, headings and page numbers.
// A document draws itself with these helpers; y grows down the page, in points.
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';

const font = (name) => fileURLToPath(new URL(`../assets/fonts/${name}.otf`, import.meta.url));
const INK = '#1f2a2c';
const LINE = '#d9dedb';
export const GREY = '#5b6b6e';
export const TEAL = '#034247';

export const LEFT = 48;
export const RIGHT = 547; // A4 is 595 points wide
export const WIDTH = RIGHT - LEFT;
export const BOTTOM = 770; // the footer sits below this line

const AUD = new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' });
export const money = (text) => AUD.format(Number(text));
export const abnText = (abn) => abn && `ABN ${abn.trim().replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/, '$1 $2 $3 $4')}`;

export function startPdf({ title, author }) {
  const doc = new PDFDocument({
    size: 'A4', bufferPages: true, margins: { top: 48, bottom: 0, left: LEFT, right: 48 },
    info: { Title: title, Author: author },
  });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('body', font('Inter-Regular'));
  doc.registerFont('bold', font('Inter-SemiBold'));

  // Returns where the text ended
  const text = (value, x, y, { bold, size = 10, color = INK, ...options } = {}) => {
    doc.font(bold ? 'bold' : 'body').fontSize(size).fillColor(color).text(value, x, y, options);
    return doc.y;
  };
  const heightOf = (value, width) => doc.font('body').fontSize(10).heightOfString(value, { width });
  const rule = (y) => doc.moveTo(LEFT, y).lineTo(RIGHT, y).lineWidth(0.75).strokeColor(LINE).stroke();
  const newPage = () => {
    doc.addPage();
    return 48;
  };

  // A heading with lines under it; empty lines are left out. Returns where it ended.
  const block = (heading, lines, x, y, width) => {
    let end = text(heading, x, y, { size: 9, color: GREY, width }) + 3;
    lines.filter(Boolean).forEach((line, i) => {
      end = text(line, x, end, { bold: i === 0, width }) + 2;
    });
    return end;
  };

  // Now that the number of pages is known, go back and number them. Resolves to the file.
  const finish = (footer) => {
    const { count } = doc.bufferedPageRange();
    for (let n = 0; n < count; n += 1) {
      doc.switchToPage(n);
      text(footer, LEFT, 795, { size: 8, color: GREY, width: 350, lineBreak: false });
      text(`Page ${n + 1} of ${count}`, 447, 795, { size: 8, color: GREY, width: 100, align: 'right', lineBreak: false });
    }
    doc.end();
    return finished;
  };

  // A signature: an SVG path of 300 by 120, made smaller
  const drawing = (path, x, y, scale) => {
    doc.save().translate(x, y).scale(scale).path(path).lineWidth(3).lineCap('round').lineJoin('round').strokeColor(INK).stroke().restore();
  };

  // Documents without a footer, such as a brochure, end here
  const close = () => {
    doc.end();
    return finished;
  };

  return { doc, text, heightOf, rule, newPage, block, drawing, finish, close };
}
