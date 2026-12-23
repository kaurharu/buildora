// Asset register (G1): the machines, vehicles and tools of the business
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePages } from '../../hooks/usePages.js';
import LoadMore from '../../components/LoadMore.jsx';
import { formatDay } from '../projects/labels.js';
import { CATEGORIES } from './labels.js';

const FILTERS = [['active', 'Active'], ['archived', 'Archived']];

export default function AssetsPage() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [category, setCategory] = useState('');
  const list = usePages(`/api/v1/assets?status=${status}&category=${category}&q=${encodeURIComponent(q.trim())}`);
  const filtered = q.trim() !== '' || status === 'archived' || category !== '';

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Assets</h1>
        <Link className="btn btn--primary" to="/assets/new">+ Add asset</Link>
      </div>
      <p><Link to="/assets/plan">See the bookings of a week ›</Link><br /><Link to="/equipment">Check equipment out and in ›</Link><br /><Link to="/assets/checks">Services and papers ›</Link></p>
      <input className="search" type="search" aria-label="Search assets" placeholder="Search number, name, serial or place" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters" role="group" aria-label="Show">
        {FILTERS.map(([key, label]) => (
          <button key={key} type="button" className={`filter${status === key ? ' is-active' : ''}`} aria-pressed={status === key} onClick={() => setStatus(key)}>
            {label}
          </button>
        ))}
        <select className="select" aria-label="Type" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(CATEGORIES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>

      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.error && <p className="field__error">{list.error.message}</p>}
      {!list.loading && list.items?.length === 0 && (
        <div className="card empty">
          <strong>{filtered ? 'No assets found' : 'No assets yet'}</strong>
          {!filtered && <p className="muted">Add the machines, vehicles and tools your business owns.</p>}
        </div>
      )}
      <ul className="list">
        {list.items?.map((a) => (
          <li key={a.id}>
            <Link to={`/assets/${a.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{a.number} · {a.name}</strong>
                <span className="muted">{[CATEGORIES[a.category], a.makeModel].filter(Boolean).join(' · ')}</span>
                {a.bookedFor
                  ? <span className="small">At {a.bookedFor.projectName} until {formatDay(a.bookedFor.until)}</span>
                  : a.keptAt && <span className="muted small">Kept at {a.keptAt}</span>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
