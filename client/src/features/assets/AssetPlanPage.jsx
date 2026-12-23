// Which machine is where in one week, and which are free (G1, feature 4.2)
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import WeekPicker, { addDays } from '../time/WeekPicker.jsx';

const dayName = (date, style = 'long') => new Date(`${date}T00:00:00`).toLocaleDateString('en-AU', { weekday: style, day: 'numeric', month: 'short' });

export default function AssetPlanPage() {
  const [params] = useSearchParams();
  const week = params.get('week') || '';
  const { data, error } = useLoad(() => api(`/api/v1/assets/bookings?week=${encodeURIComponent(week)}`), [week]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { weekStart, today, assets, bookings } = data;
  const free = assets.filter((a) => !bookings.some((b) => b.assetId === a.id));

  return (
    <div className="screen">
      <Link to="/assets" className="back-link">‹ Assets</Link>
      <h1>Bookings</h1>
      <WeekPicker weekStart={weekStart} today={today} allowFuture />
      {free.length > 0 && (
        <p className="muted small">Free all week: {free.map((a, i) => <span key={a.id}>{i > 0 && ', '}<Link to={`/assets/${a.id}`}>{a.number} {a.name}</Link></span>)}</p>
      )}
      <div className="roster">
        {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((day) => {
          const out = assets.flatMap((a) => bookings.filter((b) => b.assetId === a.id && b.firstDay <= day && b.lastDay >= day).map((b) => ({ ...b, asset: a })));
          return (
            <section key={day} className={`roster__day${day === today ? ' is-today' : ''}`} aria-label={dayName(day)}>
              <h2>{dayName(day, 'short')}</h2>
              {out.length === 0 && <p className="muted small">Nothing booked</p>}
              {out.map((b) => (
                <div key={b.id} className="roster__shift">
                  <Link to={`/assets/${b.assetId}`}>{b.asset.number} {b.asset.name}</Link>
                  <span className="muted small">{b.projectName}</span>
                </div>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
