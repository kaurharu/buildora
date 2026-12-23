// Messages (3.15): the office sees a list of people, a worker goes straight to their own conversation
import { Link } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import { workerType } from '../employees/labels.js';
import { formatDay } from '../projects/labels.js';
import { dayBox, timeText } from '../time/hours.js';
import Conversation from './Conversation.jsx';

const when = (at) => (dayBox(new Date(at)) === dayBox(new Date()) ? timeText(at) : formatDay(dayBox(new Date(at))));

function People() {
  const { data, error } = useLoad(() => api('/api/v1/messages'));
  return (
    <div className="screen narrow">
      <h1>Messages</h1>
      <p className="muted">Everyone in your office sees the same conversations.</p>
      {error && <p className="field__error">{error.message}</p>}
      {!data && !error && <p className="muted">Loading…</p>}
      {data?.items.length === 0 && <div className="card empty"><strong>Nobody to write to yet</strong><p className="muted">Add workers and supervisors in Users (Staff).</p></div>}
      <ul className="list">
        {data?.items.map((p) => (
          <li key={p.id}>
            <Link to={`/messages/${p.id}`} className="list-card">
              <div className="list-card__main">
                <strong>{p.fullName}</strong>
                {p.lastAt
                  ? <span className="muted message-preview">{p.lastKind === 'note' ? 'Note: ' : !p.lastFromThem && 'Office: '}{p.lastBody}</span>
                  : <span className="muted">{workerType(p)}</span>}
                {p.lastAt && <span className="muted small">{when(p.lastAt)}</span>}
              </div>
              {p.unread > 0 && <span className="status-chip status-chip--pending">{p.unread} new</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function MessagesPage() {
  const { user } = useAuth();
  if (['owner', 'office_admin'].includes(user.role)) return <People />;
  return (
    <div className="screen narrow">
      <h1>Messages</h1>
      <p className="muted">With the office of {user.tenant.businessName}</p>
      <Conversation staffId={user.id} />
    </div>
  );
}
