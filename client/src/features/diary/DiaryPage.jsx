// The site diary (1.24): the office sees all sites, a supervisor their own
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import LoadMore from '../../components/LoadMore.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { usePages } from '../../hooks/usePages.js';
import { formatDay } from '../projects/labels.js';
import { crewText, hoursText, WEATHER } from './diaryText.js';

export default function DiaryPage() {
  const [params, setParams] = useSearchParams();
  const project = params.get('project') || '';
  const q = params.get('q') || '';
  const [typed, setTyped] = useState(q);
  const { data } = useLoad(() => api('/api/v1/projects'), []);
  const list = usePages(`/api/v1/diary?project=${project}&q=${encodeURIComponent(q)}`);
  const go = (change) => setParams(Object.fromEntries(Object.entries({ project, q, ...change }).filter(([, v]) => v)), { replace: true });
  return (
    <div className="screen narrow">
      <div className="screen__head screen__head--split">
        <h1>Site diary</h1>
        <Link className="btn btn--primary" to={`/diary/new${project && `?project=${project}`}`}>+ Write</Link>
      </div>
      {data?.items.length > 1 && (
        <select className="select select--block" aria-label="Project" value={project} onChange={(e) => go({ project: e.target.value })}>
          <option value="">All projects</option>
          {data.items.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <form className="inline-form" role="search" onSubmit={(e) => { e.preventDefault(); go({ q: typed.trim() }); }}>
        <input type="search" aria-label="Search the diary" placeholder="Search, for example crane" maxLength={100} value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button type="submit" className="btn btn--secondary">Search</button>
      </form>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><p className="muted">{q || project ? 'Nothing found.' : 'Nothing written yet.'}</p></div>}
      <ul className="list">
        {list.items?.map((d) => (
          <li key={d.id}>
            <Link to={`/diary/${d.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{formatDay(d.day)} · {d.projectName}</strong>
                <span className="diary-short">{d.notes}</span>
                <span className="muted small">
                  {[d.weather && WEATHER[d.weather], d.hoursLost > 0 && hoursText(d.hoursLost), d.crew > 0 && crewText(d.crew), d.photoCount > 0 && `📷 ${d.photoCount}`, d.writtenBy].filter(Boolean).join(' · ')}
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
