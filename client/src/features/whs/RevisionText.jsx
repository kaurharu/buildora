// The text of one SWMS revision: its steps, the safety gear and the files. Everyone reads the same.
import ReceiptGrid from '../expenses/ReceiptGrid.jsx';

export default function RevisionText({ revision: r }) {
  return (
    <>
      {r.steps.map((s, i) => (
        <section key={i} className="card">
          <h2 className="card__title">{i + 1}. {s.task}</h2>
          <strong className="small">What can go wrong</strong><p className="pre-line">{s.hazards}</p>
          <strong className="small">How to work safely</strong><p className="pre-line">{s.controls}</p>
        </section>
      ))}
      {r.gear && <section className="card"><h2 className="card__title">Safety gear</h2><p className="pre-line">{r.gear}</p></section>}
      {r.files.length > 0 && <section className="card"><h2 className="card__title">Files</h2><ReceiptGrid receipts={r.files} noun="file" /></section>}
    </>
  );
}
