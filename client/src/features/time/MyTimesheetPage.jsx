// My hours by week, and which of them the office has approved
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import EntryDetails from './EntryDetails.jsx';
import WeekPicker from './WeekPicker.jsx';
import { hoursText } from './hours.js';

export default function MyTimesheetPage() {
  const [params] = useSearchParams();
  const week = params.get('week') || '';
  const { data, error } = useLoad(() => api(`/api/v1/timesheets/mine?week=${encodeURIComponent(week)}`), [week]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  return (
    <div className="screen narrow">
      <h1>My timesheet</h1>
      <WeekPicker weekStart={data.weekStart} today={data.today} />
      <p>Total: <strong>{hoursText(data.totalMinutes)}</strong></p>
      {data.entries.length === 0 && <div className="card empty"><p className="muted">No hours in this week.</p></div>}
      <ul className="list">
        {data.entries.map((e) => (
          <li key={e.id} className="list-card">
            <EntryDetails entry={e} />
            {e.approved && <span className="chip">Approved</span>}
          </li>
        ))}
      </ul>
      <p className="muted small">Is something wrong? Tell your office. They can change hours until they are approved.</p>
    </div>
  );
}
