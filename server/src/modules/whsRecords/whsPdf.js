// Draws the safety records of a project as an A4 PDF, for example for an inspector (I5)
import { dayText, momentText } from '../../lib/dates.js';
import { BOTTOM, GREY, LEFT, startPdf, TEAL, WIDTH } from '../../lib/pdf.js';

export function whsPdf(r) {
  const { text, heightOf, rule, newPage, drawing, finish } = startPdf({ title: `WHS records ${r.project.name}`, author: r.businessName });
  let y = 48;
  const room = (height) => { if (y + height > BOTTOM) y = newPage(); };
  const line = (value, options = {}) => { room(Math.min(heightOf(value, WIDTH), 600)); y = text(value, LEFT, y, { width: WIDTH, ...options }) + 3; };
  const small = (value) => line(value, { size: 9, color: GREY });
  const section = (title, count) => { room(80); y += 14; line(`${title} (${count})`, { bold: true, size: 14, color: TEAL }); rule(y); y += 8; if (!count) small('No records.'); };
  const title = (value) => { room(60); y += 6; line(value, { bold: true, size: 11 }); };
  const labelled = (label, value) => { if (value) line(`${label}: ${value}`); };
  // Two signatures next to each other
  const signatures = (people) => {
    people.forEach((p, i) => {
      const x = LEFT + (i % 2) * (WIDTH / 2);
      if (i % 2 === 0) room(62);
      drawing(p.signature, x, y, 0.3);
      text([p.name, p.company].filter(Boolean).join(', '), x + 100, y + 4, { size: 9, width: WIDTH / 2 - 108, height: 24, ellipsis: true });
      text(momentText(p.signedAt), x + 100, y + 30, { size: 8, color: GREY, width: WIDTH / 2 - 108 });
      if (i % 2 === 1 || i === people.length - 1) y += 48;
    });
  };

  line(r.businessName, { bold: true, size: 18, color: TEAL });
  line(`Work health and safety records: ${r.project.name}`, { bold: true, size: 13 });
  if (r.project.address) small(r.project.address);
  small(`Printed ${momentText(new Date())}. ${r.keepUntil ? `Keep until ${dayText(r.keepUntil)}.` : `Keep for ${r.keepYears} years after the project is closed.`} Photos and files are in Buildora.`);

  section('Incidents', r.incidents.length);
  for (const i of r.incidents) {
    title(i.title);
    small([i.severityLabel, `${dayText(i.happenedOn)}, ${i.happenedAt}`, i.place, `reported by ${i.reportedBy}`, i.status, `photos: ${i.photos}`].filter(Boolean).join(' · '));
    line(i.description);
    labelled('Hurt', i.injured);
    labelled('Done right away', i.firstResponse);
    if (i.regulatorToldOn) labelled('Regulator told', [dayText(i.regulatorToldOn), i.regulatorReference].filter(Boolean).join(', reference '));
    for (const w of i.witnesses) labelled('Witness', [w.name, w.contact, w.statement].filter(Boolean).join(', '));
    for (const a of i.actions) labelled('Action', `${a.task} (${a.person}, by ${dayText(a.dueOn)}, ${a.doneAt ? `done ${momentText(a.doneAt)}` : 'not done yet'})`);
  }

  section('Toolbox talks', r.talks.length);
  for (const t of r.talks) {
    title(t.topic);
    small([dayText(t.heldOn), `led by ${t.ledBy}`, t.finishedAt ? 'finished' : 'not finished', `photos: ${t.photos}`].join(' · '));
    if (t.notes) line(t.notes);
    signatures(t.signatures);
  }

  section('Site inductions', r.inductions.length);
  // People who signed the same text stand together under it
  const texts = Map.groupBy(r.inductions, (x) => JSON.stringify([x.points, x.emergency]));
  for (const people of texts.values()) {
    title('Rules');
    people[0].points.forEach((p, n) => line(`${n + 1}. ${p}`));
    labelled('In an emergency', people[0].emergency);
    y += 4;
    signatures(people.map((p) => ({ ...p, company: `valid until ${dayText(p.expiresOn)}` })));
  }

  section('SWMS', r.swms.length);
  for (const s of r.swms) {
    title(`${s.title}, revision ${s.number}`);
    small(`${s.trade} · published ${momentText(s.publishedAt)} · review by ${dayText(s.reviewOn)}`);
    s.steps.forEach((step, n) => line(`${n + 1}. ${step.task}\nWhat can go wrong: ${step.hazards}\nHow to work safely: ${step.controls}`));
    labelled('Safety gear', s.gear);
    line(s.signatures.length ? `Signed by everyone listed here, also from other projects: ${s.signatures.map((g) => `${g.name} (${momentText(g.signedAt)})`).join(', ')}` : 'Nobody signed this revision.');
  }
  return finish(`${r.businessName} · WHS records · ${r.project.name}`);
}
