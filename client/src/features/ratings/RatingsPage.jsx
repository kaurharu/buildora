// The ratings our own business received (H5)
import { Link } from 'react-router-dom';
import LoadMore from '../../components/LoadMore.jsx';
import { usePages } from '../../hooks/usePages.js';
import { StarLines, Stars } from './Stars.jsx';

export default function RatingsPage() {
  const list = usePages('/api/v1/ratings/received');
  const average = list.page?.average;
  return (
    <div className="screen narrow">
      <Link to="/jobs-for-others" className="back-link">‹ Jobs for other contractors</Link>
      <h1>Your ratings</h1>
      {list.error && <p className="field__error">{list.error.message}</p>}
      {list.loading && !list.items && <p className="muted">Loading…</p>}
      {list.items?.length === 0 && <div className="card empty"><strong>No ratings yet</strong><p className="muted">After you finish a job, the contractor and their client can rate it.</p></div>}
      {average?.count > 0 && (
        <section className="card">
          <h2 className="card__title"><Stars value={average.average} /></h2>
          <p className="muted small">Average of {average.count} {average.count === 1 ? 'rating' : 'ratings'}. Every contractor sees this in the directory, without the comments.</p>
          <StarLines rating={average} />
        </section>
      )}
      <ul className="list">
        {list.items?.map((r) => (
          <li key={r.id} className="card">
            <h2 className="card__title">{r.side === 'client' ? `Client of ${r.mainName}` : r.mainName}</h2>
            <p className="muted small">{r.by} · <Link to={`/jobs-for-others/${r.jobId}`}>{r.trade}, {r.projectName}</Link></p>
            <StarLines rating={r} />
            {r.comment && <p className="pre-line">{r.comment}</p>}
          </li>
        ))}
      </ul>
      <LoadMore list={list} />
    </div>
  );
}
