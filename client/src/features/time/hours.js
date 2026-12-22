// 455 minutes → "7 h 35 min"
export function hoursText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h} h`, (m > 0 || h === 0) && `${m} min`].filter(Boolean).join(' ');
}

export const timeText = (iso) => new Date(iso).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' });

export const BREAKS = [[0, 'No break'], [15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [90, '1 h 30 min'], [120, '2 hours']];

// "07:15" for a time box
export function timeBox(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}`;
}

// The moment of "15:30" on the day of a clock-in. A time before the clock-in means the next morning (night shift).
export function momentAfter(clockedInAt, time) {
  const [h, m] = time.split(':').map(Number);
  const start = new Date(clockedInAt);
  const at = new Date(start);
  at.setHours(h, m, 59, 0); // the end of the minute, so "out at 7:15" works for someone who came in at 7:15:20
  if (at < start) at.setDate(at.getDate() + 1);
  // This very minute counts as now. Any later time is sent as typed, and the API refuses it.
  const now = Date.now();
  return new Date(at - now < 60_000 ? Math.min(at, now) : at).toISOString();
}

// "2026-12-23" for a date box, in the person's own time zone
export const dayBox = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const momentOn = (day, time) => new Date(`${day}T${time}:00`).toISOString();

// "07:00" → "7:00 am", for planned times that have no date
export function clockText(time) {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
}
