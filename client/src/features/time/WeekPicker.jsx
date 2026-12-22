// Goes from week to week. The week stays in the address, so Back and refresh keep it.
import { useSearchParams } from 'react-router-dom';
import { formatDay } from '../projects/labels.js';

export function addDays(date, days) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export default function WeekPicker({ weekStart, today, allowFuture = false }) {
  const [, setParams] = useSearchParams();
  const go = (week) => setParams({ week }, { replace: true });
  const end = addDays(weekStart, 6);
  return (
    <div className="week-picker">
      <button type="button" className="icon-btn" aria-label="Week before" onClick={() => go(addDays(weekStart, -7))}>‹</button>
      <strong>{formatDay(weekStart)} to {formatDay(end)}</strong>
      <button type="button" className="icon-btn" aria-label="Week after" disabled={!allowFuture && end >= today} onClick={() => go(addDays(weekStart, 7))}>›</button>
    </div>
  );
}
