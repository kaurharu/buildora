// Everything in one calendar (K6): a month to look at, and the list of the chosen day
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { addDays } from '../time/WeekPicker.jsx';

const KINDS = [['site', 'Site'], ['delivery', 'Deliveries'], ['subcontractor', 'Subcontractors'], ['equipment', 'Equipment'], ['people', 'Leave'], ['money', 'Money']];
const LABEL = Object.fromEntries(KINDS);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const say = (date, options) => new Date(`${date}T00:00:00`).toLocaleDateString('en-AU', options);
const longDay = (date) => say(date, { weekday: 'long', day: 'numeric', month: 'long' });

function moveMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

export default function CalendarPage() {
  const [params, setParams] = useSearchParams();
  const month = params.get('month') || '';
  const { data, error } = useLoad(() => api(`/api/v1/calendar?month=${encodeURIComponent(month)}`), [month]);
  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;

  const { from, to, today } = data;
  const show = params.get('show');
  const items = LABEL[show] ? data.items.filter((i) => i.kind === show) : data.items;
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  // The chosen day, or today when it is on the page, or the first of the month
  const asked = params.get('day');
  const inMonth = today.slice(0, 7) === data.month;
  const chosen = days.includes(asked) ? asked : (inMonth ? today : `${data.month}-01`);
  const on = (day) => items.filter((i) => i.firstDay <= day && i.lastDay >= day);
  // The month, the day and the filter stay in the address, so Back and refresh keep them
  const go = (change) => setParams(Object.fromEntries(Object.entries({ month: data.month, day: chosen, show, ...change }).filter(([, v]) => v)), { replace: true });
  const list = on(chosen);

  return (
    <div className="screen">
      <div className="screen__head screen__head--split">
        <h1>Calendar</h1>
        <Link className="btn btn--primary" to={`/calendar/new?day=${chosen}`}>+ Add event</Link>
      </div>
      <div className="filters" role="group" aria-label="Show">
        {[[null, 'All'], ...KINDS].map(([key, label]) => (
          <button key={label} type="button" className={`filter${(LABEL[show] ? show : null) === key ? ' is-active' : ''}`} aria-pressed={(LABEL[show] ? show : null) === key} onClick={() => go({ show: key })}>
            {key && <span className={`cal-dot cal-dot--${key}`} aria-hidden="true" />} {label}
          </button>
        ))}
      </div>
      <div className="week-picker">
        <button type="button" className="icon-btn" aria-label="Month before" onClick={() => go({ month: moveMonth(data.month, -1), day: null })}>‹</button>
        <strong>{say(`${data.month}-01`, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="icon-btn" aria-label="Month after" onClick={() => go({ month: moveMonth(data.month, 1), day: null })}>›</button>
      </div>
      <div className="cal">
        {WEEKDAYS.map((d) => <span key={d} className="cal__weekday" aria-hidden="true">{d}</span>)}
        {days.map((day) => {
          const entries = on(day);
          const names = ['cal__day', day.slice(0, 7) !== data.month && 'is-outside', day === today && 'is-today', day === chosen && 'is-chosen'].filter(Boolean).join(' ');
          return (
            <button key={day} type="button" className={names} aria-pressed={day === chosen} onClick={() => go({ day })}
              aria-label={`${longDay(day)}, ${entries.length === 0 ? 'nothing' : entries.length === 1 ? '1 entry' : `${entries.length} entries`}`}>
              <span className="cal__number">{Number(day.slice(8))}</span>
              <span className="cal__dots">{[...new Set(entries.map((i) => i.kind))].map((k) => <span key={k} className={`cal-dot cal-dot--${k}`} />)}</span>
              <span className="cal__titles">
                {entries.slice(0, 3).map((i) => <span key={`${i.id}${i.title}`} className={`cal__title cal__title--${i.kind}`}>{i.title}</span>)}
                {entries.length > 3 && <span className="muted">{entries.length - 3} more</span>}
              </span>
            </button>
          );
        })}
      </div>
      <section aria-label="Chosen day">
        <h2>{longDay(chosen)}</h2>
        {list.length === 0 && <p className="muted">Nothing on this day.</p>}
        <ul className="list">
          {list.map((i) => (
            <li key={`${i.kind}${i.id}${i.title}`}>
              <Link to={i.link} className="list-card">
                <div className="list-card__main">
                  <strong>{i.time && `${i.time} `}{i.title}</strong>
                  {i.detail && <span className="muted">{i.detail}</span>}
                  {i.firstDay !== i.lastDay && <span className="muted small">{say(i.firstDay, { day: 'numeric', month: 'short' })} to {say(i.lastDay, { day: 'numeric', month: 'short' })}</span>}
                </div>
                <span className="muted small"><span className={`cal-dot cal-dot--${i.kind}`} aria-hidden="true" /> {LABEL[i.kind]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
