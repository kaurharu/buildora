// Global search (6.3): projects, people and files, only within what you can already open
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';

const ROLE = { owner: 'Owner', office_admin: 'Office Admin', supervisor: 'Site Supervisor', employee: 'Employee', client: 'Client' };

export default function SearchPage() {
  const [q, setQ] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  // Debounce: wait until typing pauses for 300 ms, so we do not call the API on every key
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      setResult(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        setError(null);
        setResult(await api(`/api/v1/search?q=${encodeURIComponent(text)}`));
      } catch (err) {
        setError(err.message);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [q]);

  const nothing = result && !result.projects.length && !result.people.length && !result.files.length;

  return (
    <div className="screen narrow">
      <h1>Search</h1>
      <input className="search" type="search" autoFocus aria-label="Search Buildora" placeholder="Project, suburb, person or file" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <p className="field__error">{error}</p>}
      {q.trim().length > 0 && q.trim().length < 2 && <p className="muted">Type at least 2 letters.</p>}
      {nothing && <div className="card empty"><strong>No results for “{result.q}”</strong></div>}

      {result?.projects.length > 0 && (
        <section>
          <h2 className="card__title">Projects</h2>
          <ul className="list">
            {result.projects.map((p) => (
              <li key={p.id}><Link className="list-card" to={`/projects/${p.id}`}><span className="list-card__main"><strong>{p.name}</strong><span className="muted small">{p.suburb}</span></span></Link></li>
            ))}
          </ul>
        </section>
      )}
      {result?.people.length > 0 && (
        <section>
          <h2 className="card__title">People</h2>
          <ul className="list">
            {result.people.map((u) => (
              <li key={u.id}>
                <Link className="list-card" to={u.role === 'client' ? `/clients/${u.id}` : `/users/${u.id}`}>
                  <span className="list-card__main"><strong>{u.fullName}</strong><span className="muted small">{ROLE[u.role]} · {u.email}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {result?.files.length > 0 && (
        <section>
          <h2 className="card__title">Photos and documents</h2>
          <ul className="list">
            {result.files.map((f) => (
              <li key={f.id}>
                <Link className="list-card" to={`/projects/${f.projectId}?tab=${f.kind === 'photo' ? 'photos' : 'documents'}`}>
                  <span className="list-card__main"><strong>{f.kind === 'photo' ? '📷' : '📄'} {f.name}</strong><span className="muted small">{f.projectName}{f.category ? ` · ${f.category}` : ''}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
