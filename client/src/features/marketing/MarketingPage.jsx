// Marketing (J1): the details of the business, and the brochure of every project
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import BusinessForm from './BusinessForm.jsx';

export default function MarketingPage() {
  const toast = useToast();
  const { data, error, setData } = useLoad(() => api('/api/v1/marketing'));
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { business, projects } = data;

  return (
    <div className="screen narrow">
      <h1>Marketing</h1>
      <p className="muted">Make a brochure of one project, or a portfolio of several, as a PDF to print or send.</p>
      <details className="card" open={!business.saved}>
        <summary><strong>Your business details</strong></summary>
        <p className="muted small">Printed on every page of a brochure. {!business.saved && 'Please check them once: we filled in what we know from the owner’s account.'}</p>
        <BusinessForm business={business} withAbout submitLabel="Save business details" onSaved={(res) => { setData({ ...data, ...res }); toast('Saved'); }} />
      </details>
      <Link className="btn btn--secondary btn--block" to="/marketing/portfolio">Make a portfolio of several projects</Link>
      <h2>Projects</h2>
      {projects.length === 0 && <div className="card empty"><strong>No projects yet</strong></div>}
      <ul className="list">
        {projects.map((p) => (
          <li key={p.id}>
            <Link to={`/marketing/${p.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{p.name}</strong>
                <span className="muted small">{p.started ? `Brochure: ${p.title}${p.ready ? '' : ' (not finished)'}` : 'No brochure yet'}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
