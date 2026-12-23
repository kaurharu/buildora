// The portfolio (J2): 2 to 4 finished brochures become one PDF about the business
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import BusinessForm from './BusinessForm.jsx';

const MIN = 2;
const MAX = 4;

export default function PortfolioPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api('/api/v1/marketing'));
  const [chosen, setChosen] = useState([]);
  const [templateId, setTemplateId] = useState('');
  const [checking, setChecking] = useState(false);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  const { business, projects, portfolioTemplates } = data;
  const ready = projects.filter((p) => p.ready);
  const started = projects.filter((p) => p.started && !p.ready);

  function toggle(id) {
    if (chosen.includes(id)) setChosen(chosen.filter((c) => c !== id));
    else if (chosen.length === MAX) toast(`Choose ${MAX} projects or fewer`);
    else setChosen([...chosen, id]);
  }
  async function make({ business: next }) {
    setData({ ...data, business: next });
    await downloadFile('/api/v1/marketing/portfolio/pdf', `Portfolio ${business.name.replace(/[\\/:*?"<>|]/g, ' ')}.pdf`, { method: 'POST', body: { projectIds: chosen, templateId: templateId || null } });
    setChecking(false);
    toast('PDF downloaded');
  }

  return (
    <div className="screen narrow">
      <Link to="/marketing" className="back-link">‹ Marketing</Link>
      <h1>Portfolio</h1>
      <p className="muted">Choose {MIN} to {MAX} projects in the order you want. Number 1 is the large picture on the cover.</p>
      {ready.length < MIN && (
        <div className="card empty">
          <strong>You need {MIN} finished brochures</strong>
          <p className="muted">A portfolio uses the title, story and photos of your brochures. You have {ready.length} so far.</p>
          <Link className="btn btn--secondary" to="/marketing">Make a brochure</Link>
        </div>
      )}
      <ul className="list">
        {ready.map((p) => {
          const at = chosen.indexOf(p.id);
          return (
            <li key={p.id}>
              <button type="button" className={`list-card portfolio-pick${at >= 0 ? ' is-chosen' : ''}`} aria-pressed={at >= 0} onClick={() => toggle(p.id)}>
                <span className="list-card__main">
                  <strong>{p.title}</strong>
                  <span className="muted small">{[p.suburb, p.state].filter(Boolean).join(', ')}</span>
                </span>
                {at >= 0 && <span className="portfolio-pick__number">{at + 1}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {started.length > 0 && (
        <p className="muted small">Not finished yet: {started.map((p, i) => <span key={p.id}>{i > 0 && ', '}<Link to={`/marketing/${p.id}`}>{p.title}</Link></span>)}</p>
      )}
      {portfolioTemplates.length > 1 && (
        <div className="field">
          <label htmlFor="templateId">Design</label>
          <select id="templateId" className="select select--block" value={templateId || portfolioTemplates[0].id} onChange={(e) => setTemplateId(e.target.value)}>
            {portfolioTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
      )}
      {ready.length >= MIN && !checking && (
        <button type="button" className="btn btn--primary btn--block" disabled={chosen.length < MIN} onClick={() => setChecking(true)}>Make the PDF</button>
      )}
      {checking && (
        <section className="card">
          <h2 className="card__title">Are these details still right?</h2>
          <p className="muted small">They are printed on every page. The text about your business is on the last page.</p>
          <BusinessForm business={business} withAbout submitLabel="Yes, download the PDF" busyLabel="Making the PDF…" onSaved={make} />
        </section>
      )}
    </div>
  );
}
