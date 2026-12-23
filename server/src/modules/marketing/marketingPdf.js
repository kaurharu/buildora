// The brochure of one project (J1) and the portfolio of several (J2).
// A template (J3) sets the colours and the fixed words; this file only knows where things go.
// Only the suburb is printed: a brochure is public, so a client's street and name stay out of it.
import { fileURLToPath } from 'node:url';
import { startPdf } from '../../lib/pdf.js';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 44; // side margin
const INNER = PAGE_W - 2 * M;
const INK = '#04181B';
const SOFT = '#4A5B5D';
const HEAD_FONT = fileURLToPath(new URL('../../assets/fonts/Poppins-SemiBold.woff', import.meta.url));

function painter({ title, author, template }) {
  const pdf = startPdf({ title, author });
  const { doc, text } = pdf;
  const c = template.colours;
  doc.registerFont('head', HEAD_FONT);

  const box = (x, y, w, h, color) => doc.rect(x, y, w, h).fill(color);

  // Poppins has Latin letters only. A name with other letters uses Inter, which has them.
  const headFont = (value) => {
    doc.font('head');
    return [...value].every((ch) => doc._font.font.hasGlyphForCodePoint(ch.codePointAt(0))) ? 'head' : 'bold';
  };
  // A heading that gets smaller until it fits its box. Returns where it ended.
  const head = (value, x, y, { width, size, min = 14, maxHeight = Infinity, color = INK, align }) => {
    doc.font(headFont(value));
    let s = size;
    const tooBig = () => doc.fontSize(s).heightOfString(value, { width, lineGap: -s * 0.18 }) > maxHeight
      || value.split(/\s+/).some((word) => doc.widthOfString(word) > width);
    while (s > min && tooBig()) s -= 1;
    doc.fontSize(s).fillColor(color).text(value, x, y, { width, align, lineGap: -s * 0.18, ...(maxHeight < Infinity && { height: maxHeight + s, ellipsis: true }) });
    return doc.y;
  };
  // Fills the frame completely and cuts off what sticks out
  const photo = (image, x, y, w, h) => {
    doc.save().rect(x, y, w, h).clip();
    doc.image(image, x, y, { cover: [w, h], align: 'center', valign: 'center' });
    doc.restore();
  };
  const eyebrow = (value, x, y, color, width) => text(value.toUpperCase(), x, y, { bold: true, size: 8.5, color, characterSpacing: 1.4, width });
  const paragraph = (value, x, y, width, height, size = 10.5) =>
    text((value ?? '').trim().replace(/\n\s*\n/g, '\n'), x, y, { size, color: SOFT, width, height, ellipsis: true, lineGap: 3.5, paragraphGap: 8 });

  // The logo in the top right corner of every page, on a white plate so it is readable on any photo.
  // Without a logo the name of the business stands there.
  const logo = (business) => {
    const w = 150;
    const h = 52;
    const x = PAGE_W - 24 - w;
    doc.roundedRect(x, 22, w, h, 6).fill('#FFFFFF');
    if (business.logo) doc.image(business.logo, x + 9, 22 + 7, { fit: [w - 18, h - 14], align: 'center', valign: 'center' });
    else head(business.name, x + 9, 22 + 17, { width: w - 18, size: 14, min: 8, maxHeight: 22, color: c.main, align: 'center' });
  };
  const footer = (business, color) => {
    const line = [business.name, business.phone, business.email, business.website].filter(Boolean).join('  ·  ');
    doc.font('body').fontSize(8);
    const size = Math.max(5.5, Math.min(8, (8 * INNER) / doc.widthOfString(line))); // a long line gets smaller, so the website stays on it
    text(line, M, 819, { size: size * 0.99, color, width: INNER, height: 11, ellipsis: true, align: 'center' });
  };

  const contactBand = (business, words, y) => {
    box(0, y, PAGE_W, PAGE_H - y, c.main);
    box(0, y, PAGE_W, 5, c.accent);
    const end = head(words.contactTitle, M, y + 32, { width: 265, size: 22, maxHeight: 60, color: '#FFFFFF' });
    text(words.contactText, M, end + 10, { size: 10, color: '#D5E2E0', width: 240, height: 42, ellipsis: true, lineGap: 2 });
    const x = 330;
    const width = PAGE_W - M - x;
    let line = text(business.name, x, y + 34, { bold: true, size: 12, color: c.highlight, width, height: 30, ellipsis: true }) + 5;
    const lines = [
      [business.phone], [business.email, business.email && `mailto:${business.email}`], [business.website, business.website && `https://${business.website}`], [business.address],
    ].filter(([value]) => value);
    for (const [value, link] of lines) line = text(value, x, line, { size: 10, color: '#FFFFFF', width, height: 13, ellipsis: true, ...(link && { link }) }) + 3;
    const small = [business.licence && `Licence ${business.licence}`, business.abn && `ABN ${business.abn}`].filter(Boolean).join('  ·  ');
    if (small) text(small, x, line + 5, { size: 8.5, color: '#B7CBC8', width });
  };

  // Label and value, spread over equal columns
  const factRow = (facts, x, y, width, columns) => {
    const w = width / columns;
    facts.slice(0, columns).forEach(([label, value], i) => {
      text(value, x + i * w, y, { bold: true, size: 13, color: c.main, width: w - 8, height: 17, ellipsis: true });
      text(label, x + i * w, y + 18, { size: 8.5, color: SOFT, width: w - 8 });
    });
  };
  return { ...pdf, c, box, head, photo, eyebrow, paragraph, logo, footer, contactBand, factRow };
}

const place = (p) => [p.suburb, p.state].filter(Boolean).join(', ');

// Two A4 pages, so it prints on both sides of one sheet
export function brochurePdf({ business, project, template }) {
  const { c, doc, text, box, head, photo, eyebrow, paragraph, logo, contactBand, close } = painter({ title: project.name, author: business.name, template });
  const [hero, wide, left, right] = project.photos;

  photo(hero, 0, 0, PAGE_W, 560);
  box(0, 560, PAGE_W, PAGE_H - 560, c.paper);
  box(0, 486, 392, PAGE_H - 486, c.main);
  box(0, 486, 8, PAGE_H - 486, c.accent);
  eyebrow([project.type, project.finished && `Finished ${project.finished}`].filter(Boolean).join('  ·  '), M, 526, c.highlight, 320);
  const end = head(project.name, M, 550, { width: 318, size: 38, maxHeight: 150, color: '#FFFFFF' });
  text(place(project), M, end + 14, { size: 13, color: '#D5E2E0', width: 318 });
  box(M, 772, 46, 3, c.accent);
  text('Built by', 416, 700, { size: 9, color: SOFT });
  let line = text(business.name, 416, 714, { bold: true, size: 13, color: c.main, width: 155, height: 34, ellipsis: true }) + 6;
  for (const value of [business.phone, business.email, business.website].filter(Boolean)) line = text(value, 416, line, { size: 9.5, color: SOFT, width: 155, height: 12, ellipsis: true }) + 3;
  logo(business);

  doc.addPage();
  box(0, 0, PAGE_W, PAGE_H, '#FFFFFF');
  logo(business);
  head(template.words.about, M, 40, { width: 320, size: 22, maxHeight: 30, color: c.main });
  const facts = project.facts.slice(0, 6);
  paragraph(project.story, M, 86, facts.length ? 292 : INNER, 226);
  if (facts.length) box(362, 86, PAGE_W - M - 362, 16 + facts.length * 35, c.paper);
  facts.forEach(([label, value], i) => {
    const y = 98 + i * 35;
    text(label, 378, y, { size: 8.5, color: SOFT });
    text(value, 378, y + 11, { bold: true, size: 12, color: c.main, width: 160, height: 15, ellipsis: true });
  });
  // One wide photo, two side by side, or one large and two small
  if (left && right) {
    photo(wide, M, 328, 312, 200);
    photo(left, M + 320, 328, INNER - 320, 96);
    photo(right, M + 320, 432, INNER - 320, 96);
  } else {
    const row = [wide, left].filter(Boolean);
    const width = (INNER - 8 * (row.length - 1)) / row.length;
    row.forEach((image, i) => photo(image, M + i * (width + 8), 328, width, 200));
  }
  if (project.features.length) {
    head(template.words.features, M, 544, { width: INNER, size: 15, color: c.main });
    project.features.slice(0, 6).forEach((feature, i) => {
      const x = M + (i % 2) * (INNER / 2);
      const y = 571 + Math.floor(i / 2) * 28;
      box(x, y + 4, 5, 5, c.accent);
      text(feature, x + 14, y, { size: 10, color: SOFT, width: INNER / 2 - 26, height: 26, ellipsis: true });
    });
  }
  contactBand(business, template.words, 662);
  return close();
}

// A cover, one page per project and a last page about the business
export function portfolioPdf({ business, projects, template }) {
  const { c, doc, text, box, head, photo, eyebrow, paragraph, logo, footer, contactBand, factRow, close } = painter({ title: `${template.words.title}, ${business.name}`, author: business.name, template });

  box(0, 0, PAGE_W, PAGE_H, c.main);
  const heroes = projects.map((p) => p.photos[0]);
  photo(heroes[0], 0, 0, PAGE_W, 372);
  const rest = heroes.slice(1);
  const w = (PAGE_W - 6 * (rest.length - 1)) / rest.length;
  rest.forEach((image, i) => photo(image, i * (w + 6), 378, w, 176));
  box(M, 596, 46, 4, c.accent);
  head(template.words.title, M, 614, { width: INNER, size: 52, maxHeight: 74, color: '#FFFFFF' });
  text(business.name, M, 700, { bold: true, size: 15, color: c.highlight, width: INNER });
  text(projects.map((p) => p.name).join('  ·  '), M, 726, { size: 10, color: '#D5E2E0', width: INNER, height: 40, ellipsis: true, lineGap: 3 });

  logo(business);
  footer(business, '#D5E2E0');

  projects.forEach((p, i) => {
    doc.addPage();
    box(0, 0, PAGE_W, PAGE_H, '#FFFFFF');
    photo(p.photos[0], 0, 0, PAGE_W, 372);
    box(M, 340, 64, 64, c.accent);
    head(String(i + 1).padStart(2, '0'), M, 355, { width: 64, size: 24, color: '#FFFFFF', align: 'center' });
    eyebrow([p.type, p.finished && `Finished ${p.finished}`].filter(Boolean).join('  ·  '), M + 82, 388, SOFT, 400);
    const end = head(p.name, M, 420, { width: INNER, size: 28, maxHeight: 74, color: c.main });
    text(place(p), M, end + 4, { size: 12, color: SOFT });
    paragraph(p.story, M, end + 32, INNER, 582 - end);
    box(M, 616, INNER, 1, '#E4DCCB');
    // Floor area, build time and the like. The type and year are printed above already.
    factRow(p.facts.filter(([label]) => !['Type', 'Finished'].includes(label)), M, 632, INNER, 4);
    const row = p.photos.slice(1, 3);
    const width = (INNER - 8 * (row.length - 1)) / row.length;
    row.forEach((image, k) => photo(image, M + k * (width + 8), 684, width, 120));
    logo(business);
    footer(business, SOFT);
  });

  doc.addPage();
  box(0, 0, PAGE_W, PAGE_H, c.paper);
  logo(business);
  box(M, 60, 46, 4, c.accent);
  head(template.words.about, M, 78, { width: INNER, size: 34, color: c.main });
  paragraph(business.about, M, 138, INNER, 210, 12);
  head(template.words.list, M, 372, { width: INNER, size: 15, color: c.main });
  projects.forEach((p, i) => {
    const y = 404 + i * 60;
    photo(p.photos[0], M, y, 76, 46);
    text(p.name, M + 90, y + 7, { bold: true, size: 12, color: c.main, width: 360, height: 16, ellipsis: true });
    text([place(p), p.finished].filter(Boolean).join('  ·  '), M + 90, y + 25, { size: 9.5, color: SOFT, width: 360 });
  });
  contactBand(business, template.words, 662);
  return close();
}
