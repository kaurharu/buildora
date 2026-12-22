// Material library (E3): search, and filter by category including its sub-categories
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import Icon from '../../components/Icon.jsx';
import { priceText } from './money.js';

const FILTERS = [['active', 'Active'], ['archived', 'Archived']];

export default function MaterialsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [categoryId, setCategoryId] = useState('');
  const { data: categories } = useLoad(() => api('/api/v1/material-categories'), []);
  const { data, loading, error } = useLoad(
    () => api(`/api/v1/materials?status=${status}&categoryId=${categoryId}&q=${encodeURIComponent(q.trim())}`),
    [q, status, categoryId],
  );
  const filtered = q.trim() !== '' || status === 'archived' || categoryId !== '';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Materials</h1>
        <Link className="btn btn--primary" to="/materials/new">+ Add material</Link>
      </div>
      <p><Link to="/materials/setup">Categories and units</Link></p>
      <input className="search" type="search" aria-label="Search materials" placeholder="Search name, size or supplier" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
        {categories?.items.length > 0 && (
          <select className="select" aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {categories.items.map((c) => <option key={c.id} value={c.id}>{c.path}</option>)}
          </select>
        )}
      </div>

      {loading && !data && <p className="muted">Loading…</p>}
      {error && <p className="field__error">{error.message}</p>}
      {!loading && data?.items.length === 0 && (
        <div className="card empty">
          <strong>{filtered ? 'No materials found' : 'No materials yet'}</strong>
          {!filtered && <p className="muted">Add the items you order often, with their price. You will tick them when you build an order.</p>}
        </div>
      )}
      <ul className="list">
        {data?.items.map((m) => (
          <li key={m.id}>
            <Link to={`/materials/${m.id}`} className="list-card">
              {m.pictureUrl ? <img className="thumb" src={m.pictureUrl} alt="" loading="lazy" /> : <span className="thumb thumb--empty"><Icon name="image" /></span>}
              <div className="list-card__main">
                <strong>{m.name}</strong>
                <span className="muted">{priceText(m)}</span>
                <span className="muted small">{[m.categoryName, m.supplierName].filter(Boolean).join(' · ')}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
