// Timesheets of one week: who worked, how long, and what still needs approval
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { workerType } from '../employees/labels.js';
import MyTimesheetPage from './MyTimesheetPage.jsx';
import WeekPicker from './WeekPicker.jsx';
import { hoursText } from './hours.js';

const people = (n) => (n === 1 ? '1 person has' : `${n} people have`);

function OfficeTimesheets() {
  const [params] = useSearchParams();
  const week = params.get('week') || '';
  const { data, error } = useLoad(() => api(`/api/v1/timesheets?week=${encodeURIComponent(week)}`), [week]);

  if (error) return <div className="screen"><p className="field__error">{error.message}</p></div>;
  if (!data) return <div className="screen"><p className="muted">Loading…</p></div>;
  const { weekStart, today, items, earlier } = data;
  return (
    <div className="screen">
      <h1>Timesheets</h1>
      <WeekPicker weekStart={weekStart} today={today} />
      {earlier && (
        <p className="card">{people(earlier.people)} hours to approve from before this week. <Link to={`/timesheets?week=${earlier.week}`}>Show the latest</Link></p>
      )}
      {items.length === 0 && <div className="card empty"><strong>No employees yet</strong><p className="muted">Add a worker or a Site Supervisor in Staff first.</p></div>}
      <ul className="list">
        {items.map((p) => (
          <li key={p.id}>
            <Link to={`/timesheets/${p.id}?week=${weekStart}`} className="list-card">
              <div className="list-card__main">
                <strong>{p.fullName}</strong>
                <span className="muted">{workerType(p)}</span>
                <span className="small">{p.entryCount === 0 ? 'No hours this week' : hoursText(p.totalMinutes)}{p.openCount > 0 && ' · still clocked in'}</span>
              </div>
              {p.toApprove > 0 && <span className="health-chip health-chip--yellow">To approve</span>}
              {p.entryCount > 0 && p.toApprove === 0 && p.openCount === 0 && <span className="health-chip health-chip--green">Approved</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// One address for everyone: the office sees the whole team, a worker sees their own week
export default function TimesheetsPage() {
  return ['owner', 'office_admin'].includes(useAuth().user.role) ? <OfficeTimesheets /> : <MyTimesheetPage />;
}
