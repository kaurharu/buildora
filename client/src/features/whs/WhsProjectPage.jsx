// All safety records of one project (I5), and the PDF for an inspector
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import ErrorBox from '../../components/ErrorBox.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { formatDay } from '../projects/labels.js';
import { severityLabel } from './incidentText.js';
import { momentText } from './swmsText.js';

function Section({ title, items, row }) {
  return (
    <section className="card">
      <h2 className="card__title">{title}: {items.length}</h2>
      {items.length === 0 && <p className="muted">No records.</p>}
      <ul className="sample-list">
        {items.map((x) => {
          const [path, name, text] = row(x);
          return <li key={x.id} className="sample-list__row"><div><Link to={path}>{name}</Link><span className="muted small">{text}</span></div></li>;
        })}
      </ul>
    </section>
  );
}

export default function WhsProjectPage() {
  const { projectId } = useParams();
  const url = `/api/v1/whs-records/${projectId}`;
  const { data, error } = useLoad(() => api(url), [url]);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  if (error) return <div className="screen"><Link to="/whs/records" className="back-link">‹ Records</Link><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      await downloadFile(`${url}/pdf`, `WHS-records-${data.project.name}.pdf`);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen narrow">
      <Link to="/whs/records" className="back-link">‹ Records of a project</Link>
      <h1>{data.project.name}</h1>
      <div className="info-box">{data.keepUntil ? `This project is closed. Keep these records until ${formatDay(data.keepUntil)} or longer.` : `Keep these records for at least ${data.keepYears} years after the project is closed.`}</div>
      <ErrorBox title={message} />
      <button type="button" className="btn btn--primary btn--block" disabled={busy} onClick={download}>{busy ? 'Making the PDF…' : 'Download everything as PDF'}</button>
      <Section title="Incidents" items={data.incidents} row={(i) => [`/incidents/${i.id}`, i.title, `${severityLabel(i.severity)} · ${formatDay(i.happenedOn)} · ${i.status}`]} />
      <Section title="Toolbox talks" items={data.talks} row={(t) => [`/toolbox-talks/${t.id}`, t.topic, `${formatDay(t.heldOn)} · ${t.signed} signed${t.finished ? '' : ' · not finished'}`]} />
      <Section title="Site inductions" items={data.inductions} row={(r) => [`/inductions/records/${r.id}`, r.name, `${momentText(r.signedAt)} · valid until ${formatDay(r.expiresOn)}`]} />
      <Section title="SWMS" items={data.swms} row={(s) => [`/swms/revisions/${s.id}`, s.title, `Revision ${s.number} · ${s.trade} · ${s.signed} signed`]} />
    </div>
  );
}
