// Notification centre (6.4): what happened that concerns me. Tapping one marks it read and opens it.
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useLoad } from '../../hooks/useLoad.js';
import { useToast } from '../../components/Toast.jsx';
import DeviceCard from '../../push/DeviceCard.jsx';

const ICONS = { assigned: '📋', shared_photo: '📷', shared_document: '📄', notice: '📢', quote: '💬', variation: '🔧', invoice: '🧾', hours: '⏱️', roster: '📅', leave: '🌴', pay: '💰', expense: '🛒', message: '✉️', payroll_reminder: '⏰', subcontractor: '🤝', work_package: '🛠️', compliance: '🪪', progress_claim: '🧾', defect: '🔎', rating: '⭐', safety: '🦺', equipment: '🚜', forecast: '⏳', enquiry: '🙋' };

export default function NotificationsPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const list = useLoad(() => api('/api/v1/notifications'), []);
  const items = list.data?.items || [];

  async function open(n) {
    try {
      if (!n.read) list.setData(await api(`/api/v1/notifications/${n.id}/read`, { method: 'POST' }));
    } catch (err) {
      toast(err.message);
    }
    if (n.link) navigate(n.link);
  }

  async function readAll() {
    try {
      list.setData(await api('/api/v1/notifications/read-all', { method: 'POST' }));
    } catch (err) {
      toast(err.message);
    }
  }

  return (
    <div className="screen narrow">
      <div className="screen__head screen__head--split">
        <div>
          <h1>Notifications</h1>
          {list.data && <p className="muted">{list.data.unreadCount ? `${list.data.unreadCount} unread` : 'All caught up'}</p>}
        </div>
        {list.data?.unreadCount > 0 && <button type="button" className="btn btn--secondary" onClick={readAll}>Mark all read</button>}
      </div>
      {list.error && <div className="card empty"><strong>{list.error.message}</strong></div>}
      {list.data && items.length === 0 && <div className="card empty"><strong>Nothing yet</strong><p className="muted small">You will see new photos, notices and project changes here.</p></div>}
      <DeviceCard />
      <ul className="list">
        {items.map((n) => (
          <li key={n.id}>
            <button type="button" className={`list-card notification${n.read ? '' : ' is-unread'}`} onClick={() => open(n)}>
              <span aria-hidden="true" className="notification__icon">{ICONS[n.kind] || '•'}</span>
              <span className="list-card__main">
                <strong>{n.title}{!n.read && <span className="visually-hidden"> (unread)</span>}</strong>
                {n.body && <span className="muted small">{n.body}</span>}
                <span className="muted small">{new Date(n.createdAt).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
