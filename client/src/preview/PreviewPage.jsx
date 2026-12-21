// Every not-yet-built menu item opens this screen (FR-NAV-03 to 05).
// It shows sample data only, never calls the API, and every action says "Available in a later version".
import { Navigate, useParams } from 'react-router-dom';
import PreviewBadge from '../components/PreviewBadge.jsx';
import { useToast } from '../components/Toast.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { previewItem } from '../config/menus.js';
import { SAMPLE_ROWS } from './sampleData.js';

export default function PreviewPage() {
  const { slug } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const item = previewItem(user, slug);
  if (!item) return <Navigate to="/not-allowed" replace />;

  const later = () => toast('Available in a later version');
  const rows = SAMPLE_ROWS[slug] || SAMPLE_ROWS.default;

  return (
    <div className="screen">
      <div className="screen__head">
        <h1>{item.label}</h1>
        <PreviewBadge />
      </div>
      <p className="preview-note">
        Sample data only. This screen arrives in <strong>Stage {item.stage}</strong>.
      </p>

      <section className="card">
        <h2 className="card__title">What this screen will do</h2>
        <ul className="ticks">
          {item.features.map((f) => <li key={f}>{f}</li>)}
        </ul>
      </section>

      <section className="card">
        <h2 className="card__title">Sample</h2>
        <ul className="sample-list">
          {rows.map((r) => (
            <li key={r.title} className="sample-list__row">
              <div>
                <strong>{r.title}</strong>
                <span className="muted">{r.detail}</span>
              </div>
              {r.tag && <span className="chip">{r.tag}</span>}
            </li>
          ))}
        </ul>
      </section>

      <button type="button" className="btn btn--primary btn--block" onClick={later}>
        + Add new
      </button>
    </div>
  );
}
