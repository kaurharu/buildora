// One visit in words: place, times, break, and anything the office should notice
import { formatDay } from '../projects/labels.js';
import { hoursText, timeText } from './hours.js';

const LONG_MINUTES = 12 * 60;

export default function EntryDetails({ entry: e }) {
  const enteredAtOnce = e.inBy && e.inBy === e.outBy && e.inReason === e.outReason;
  const remarks = [
    enteredAtOnce && `Entered by ${e.inBy}: ${e.inReason}`,
    !enteredAtOnce && e.inBy && `Clocked in by ${e.inBy}: ${e.inReason}`,
    !enteredAtOnce && e.outBy && `Clocked out by ${e.outBy}: ${e.outReason}`,
    e.editedBy && `Changed by ${e.editedBy}: ${e.editReason}`,
    e.clockedOutAt && !e.outBy && e.outOnSite === false && 'Clocked out away from the site',
    e.clockedOutAt && !e.outBy && e.outOnSite === null && 'Clocked out without a location',
    e.workedMinutes > LONG_MINUTES && 'More than 12 hours. Is this right?',
  ].filter(Boolean);
  return (
    <div className="list-card__main">
      <strong>{formatDay(e.workDate)} · {e.clockedOutAt ? hoursText(e.workedMinutes) : 'Still clocked in'}</strong>
      <span className="muted">{e.projectName}</span>
      <span className="muted small">
        {timeText(e.clockedInAt)} {e.clockedOutAt ? `to ${timeText(e.clockedOutAt)}` : 'until now'}{e.breakMinutes > 0 && ` · ${e.breakMinutes} min break`}
      </span>
      {remarks.map((text) => <span key={text} className="small">{text}</span>)}
    </div>
  );
}
