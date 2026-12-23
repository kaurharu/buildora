// The bars of the timeline (1.10). Drag a bar to move it, or its right end to make it longer.
// The form under the chart does the same without dragging.
import { useState } from 'react';
import { daysBetween } from './days.js';
import { addDays } from '../time/WeekPicker.jsx';

const ROW = 44;
const say = (date, options) => new Date(`${date}T00:00:00`).toLocaleDateString('en-AU', options);
const short = (date) => say(date, { day: 'numeric', month: 'short' });

function headings(from, to, dayWidth) {
  const marks = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const monthStart = day.endsWith('-01') || day === from;
    const monday = new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
    if (monthStart) marks.push({ day, text: say(day, { month: 'short', year: '2-digit' }), month: true });
    if (monday && dayWidth >= 8) marks.push({ day, text: String(Number(day.slice(8))) });
  }
  return marks;
}

export default function GanttChart({ data, dayWidth, selected, busy, onSelect, onPlan }) {
  const [drag, setDrag] = useState(null); // { id, end: only the last day moves, x: where it began, days }
  const { project, stages, finish, today, canEdit } = data;
  const planned = stages.filter((s) => s.startsOn);
  const from = addDays([project.startDate, ...planned.map((s) => s.startsOn)].sort()[0], -2);
  const to = addDays([project.targetEndDate, finish ?? ''].sort().at(-1), 14);
  const x = (day) => daysBetween(from, day) * dayWidth;
  const width = x(addDays(to, 1));

  const shown = (s) => {
    if (drag?.id !== s.id) return s;
    const endsOn = addDays(s.endsOn, drag.days);
    return drag.end ? { ...s, endsOn: endsOn < s.startsOn ? s.startsOn : endsOn } : { ...s, startsOn: addDays(s.startsOn, drag.days), endsOn };
  };
  const begin = (s, end) => (e) => {
    if (!canEdit || busy || e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag({ id: s.id, end, x: e.clientX, days: 0 });
  };
  const move = (e) => drag && setDrag((d) => ({ ...d, days: Math.round((e.clientX - d.x) / dayWidth) }));
  async function drop(e) {
    if (!drag) return;
    e.stopPropagation();
    const s = stages.find((i) => i.id === drag.id);
    const { startsOn, endsOn } = shown(s);
    // The bar stays where it was dropped until the server answers with the new plan
    if (startsOn !== s.startsOn || endsOn !== s.endsOn) await onPlan(s, { startsOn, endsOn, afterIds: s.afterIds });
    setDrag(null);
  }
  const handlers = { onPointerMove: move, onPointerUp: drop, onPointerCancel: () => setDrag(null) };

  const place = new Map(planned.map((s, i) => [s.id, { ...shown(s), row: i }]));
  const arrows = planned.flatMap((s) => s.afterIds.filter((id) => place.has(id)).map((id) => {
    const [a, b] = [place.get(id), place.get(s.id)];
    const [x1, y1, x2, y2] = [x(addDays(a.endsOn, 1)), a.row * ROW + ROW / 2, x(b.startsOn) + 5, b.row * ROW + (b.row > a.row ? 8 : ROW - 8)];
    return <path key={`${id}${s.id}`} d={`M${x1} ${y1} H${Math.max(x1 + 3, x2)} V${y2}`} markerEnd="url(#gantt-arrow)" />;
  }));

  return (
    <div className="gantt">
      <div className="gantt__names" aria-hidden="true">
        {planned.map((s) => <div key={s.id} style={{ height: ROW }}><span>{s.name}</span></div>)}
      </div>
      <div className="gantt__scroll">
        <div className="gantt__plan" style={{ width }}>
          <div className="gantt__head" aria-hidden="true">
            {headings(from, to, dayWidth).map((m) => <span key={`${m.day}${m.month}`} className={m.month ? 'is-month' : ''} style={{ left: x(m.day) }}>{m.text}</span>)}
          </div>
          <div className="gantt__rows" style={{ height: planned.length * ROW, backgroundSize: `${dayWidth * 7}px ${ROW}px` }}>
            {today >= from && today <= to && <div className="gantt__line gantt__line--today" style={{ left: x(today) + dayWidth / 2 }} title="Today" />}
            <div className="gantt__line gantt__line--target" style={{ left: x(addDays(project.targetEndDate, 1)) }} title="Target end date" />
            <svg className="gantt__arrows" width={width} height={planned.length * ROW} aria-hidden="true">
              <defs><marker id="gantt-arrow" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L6 3L0 6z" /></marker></defs>
              {arrows}
            </svg>
            {planned.map((s, i) => {
              const { startsOn, endsOn } = shown(s);
              const names = ['gantt__bar', s.spareDays === 0 && 'is-critical', s.id === selected && 'is-selected', drag?.id === s.id && 'is-moving', canEdit && 'can-move'].filter(Boolean).join(' ');
              return (
                <button key={s.id} type="button" className={names} style={{ top: i * ROW + 8, left: x(startsOn), width: (daysBetween(startsOn, endsOn) + 1) * dayWidth }}
                  aria-pressed={s.id === selected} aria-label={`${s.name}, ${short(startsOn)} to ${short(endsOn)}${s.spareDays === 0 ? ', critical' : ''}`}
                  onClick={() => onSelect(s.id)} onPointerDown={begin(s, false)} {...handlers}>
                  <span className="gantt__done" style={{ width: `${s.progressPct}%` }} />
                  {drag?.id === s.id && <span className="gantt__tip">{short(startsOn)} to {short(endsOn)}</span>}
                  {canEdit && <span className="gantt__grip" onPointerDown={begin(s, true)} />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
