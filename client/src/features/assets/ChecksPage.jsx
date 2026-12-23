// What is due for every machine, the most urgent first (G3)
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import CheckRows from './CheckRows.jsx';

export default function ChecksPage() {
  const { data, error } = useLoad(() => api('/api/v1/asset-checks'));
  return (
    <div className="screen narrow">
      <Link to="/assets" className="back-link">‹ Assets</Link>
      <h1>Services and papers</h1>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><strong>Nothing here yet</strong><p className="muted">Open an asset and add its next service or its papers.</p></div>}
      {data?.items.length > 0 && <div className="card"><CheckRows items={data.items} showAsset /></div>}
    </div>
  );
}
